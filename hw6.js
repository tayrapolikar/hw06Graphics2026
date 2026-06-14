// =============================================================================
// Computer Graphics - Exercise 6 - Interactive Bowling Game
// =============================================================================
//
// STARTING POINT
// --------------
// HW06 builds directly on the static bowling alley you created in HW05.
//
//   >>> Copy the full contents of your completed HW05 `hw5.js` into this file <<<
//   >>> (everything that builds the lane, markings, gutters, pins, the ball,  <<<
//   >>> the lighting, the UI containers, and the orbit camera), then add the  <<<
//   >>> HW06 interactive systems marked with `// TODO (HW06)` below.          <<<
//
// The bare starter scene below is the SAME one you were given in HW05, so the
// project runs out of the box. Replace `createBowlingLane()` and the rest with
// your finished HW05 scene before you start on the HW06 features.
//
// HW06 adds the INTERACTIVE layer on top of the static scene:
//   1. Aiming & controls (move/aim the ball, oscillating power meter, release)
//   2. Simplified ball physics (rolling, gutter balls, optional curve)
//   3. Pin collision & toppling
//   4. 10-frame bowling scoring
//   5. Game flow (frames, reset, end-of-roll detection)
//
// Use simplified, hand-written physics in the animate() loop. Do NOT add an
// external physics engine.
// =============================================================================

import {OrbitControls} from './OrbitControls.js'

// scene setup part!!!!!!!!!!!

// THREE.Scene is the root container that holds every object, light, and camera
const scene = new THREE.Scene();

// PerspectiveCamera(fov, aspect, near, far):
//   fov=75   → 75° vertical field of view — wide enough to feel immersive
//   aspect   → ratio of browser width/height so nothing looks stretched
//   near=0.1 → objects closer than 0.1 units get clipped (not drawn)
//   far=1000 → objects farther than 1000 units get clipped
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);

// WebGLRenderer draws the scene to a <canvas> element using the GPU
// antialias: true smooths jagged edges on diagonal geometry
const renderer = new THREE.WebGLRenderer({ antialias: true });

// size the canvas to fill the whole browser window on startup
renderer.setSize(window.innerWidth, window.innerHeight);

// respect the screen's pixel density (retina/HiDPI)
// Math.min(..., 2) caps it at 2× so we don't overload mobile GPUs.
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

// attach the renderer's <canvas> into the HTML <body>
document.body.appendChild(renderer.domElement);

// turn on shadow rendering on the GPU
renderer.shadowMap.enabled = true;

// PCFSoftShadowMap samples a small region around each shadow edge
// instead of a single point — produces soft realistic shadows
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// deep navy background — mimics the dark interior of a bowling alley
scene.background = new THREE.Color(0x1a1a2e);

// resize handler part!!!!!!!!!!!!!!

// fires whenever the browser window is resized
window.addEventListener('resize', () => {
  // recalculate the aspect ratio from the new window dimensions
  camera.aspect = window.innerWidth / window.innerHeight;
  // after changing any camera property I had to call this — it rebuilds
  // the projection matrix that maps 3D space onto the 2D screen
  camera.updateProjectionMatrix();
  // resize the renderer canvas to match the new window size
  renderer.setSize(window.innerWidth, window.innerHeight);
  // re-clamp pixel ratio in case the window moved to a different screen
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

// lightning part!!!!!!!!!!!!!!

// ambientLight illuminates all surfaces equally from all directions — no shadows
// has no position, keeps dark-side surfaces from going completely black
// intensity 0.35 is a gentle fill
const ambientLight = new THREE.AmbientLight(0xffffff, 0.35);
scene.add(ambientLight);

// HemisphereLight(skyColor, groundColor, intensity):
// simulates environmental bounce light — cool bluish from above (ceiling),
// warm tan from below (light bouncing off the wooden lane)
// this fakes global illumination cheaply and makes the scene feel natural
const hemiLight = new THREE.HemisphereLight(0xaaaaff, 0xc8945a, 0.2);
scene.add(hemiLight);

// DirectionalLight shoots parallel rays from one direction — like a long bank
// of fluorescent tube lights running the full length of the alley ceiling
const directionalLight = new THREE.DirectionalLight(0xfff8e7, 1.0);
// position it high above the lane, angled slightly toward the pin end
directionalLight.position.set(0, 25, -20);
directionalLight.castShadow = true;

// shadow map resolution — higher = sharper shadows, more GPU cost
// 2048×2048 is a good quality/performance balance
directionalLight.shadow.mapSize.width = 2048;
directionalLight.shadow.mapSize.height = 2048;

// the shadow camera is an orthographic frustum attached to the light
// left/right/top/bottom are in the LIGHT's local space and must be large
// enough to contain the entire scene we want to receive shadows
// the lane spans z=+15 (approach) to z=-60 (pin deck), so we set the
// frustum to cover that range from the light's vantage point
directionalLight.shadow.camera.near   =  1;
directionalLight.shadow.camera.far    = 110;
directionalLight.shadow.camera.left   = -12;
directionalLight.shadow.camera.right  =  12;
directionalLight.shadow.camera.top    =  55;
directionalLight.shadow.camera.bottom = -10;
scene.add(directionalLight);

// SpotLight(color, intensity, distance, angle, penumbra, decay):
//   color      → warm yellowish-white, like an overhead halogen lamp
//   intensity  → 1.4 — strong focused beam
//   distance   → 45 — falls off to zero at 45 units
//   angle      → Math.PI/5 — 36° cone
//   penumbra   → 0.4 — soft edge on the spotlight cone
//   decay      → 1 — realistic light falloff with distance
// positioned directly above the pin formation to give them dramatic lighting
const pinLight = new THREE.SpotLight(0xfffde0, 1.4, 45, Math.PI / 5, 0.4, 1);
pinLight.position.set(0, 15, -57);
// the spotlight always aims at its target object. we place the target
// at the center of the pin formation and add it to the scene
pinLight.target.position.set(0, 0, -58);
pinLight.castShadow = true;
pinLight.shadow.mapSize.width  = 1024;
pinLight.shadow.mapSize.height = 1024;
scene.add(pinLight);
scene.add(pinLight.target); // THREE.js requires the target to be in the scene

// utility part!!!!!!!!!!!!!

// THREE.js uses radians for all rotations. this converts degrees → radians
function degrees_to_radians(degrees) {
  var pi = Math.PI;
  return degrees * (pi / 180);
}

// HW06 gameplay objects and state.
let bowlingBall;
let aimGuide;
let powerMeterFill;
let phaseText;

// stores all pin groups and their gameplay state for collision/toppling
let pins = [];

const clock = new THREE.Clock();
const ballRadius = 0.45;
// GAME STATE — controls the current "phase" of a single roll and the physics

const gameState = {
  phase: 'aiming', // aiming → power → rolling → resolving → (back to aiming)
  aimX: 0,         // current X position of the ball along the foul line
  aimAngle: 0,     // launch angle (radians) relative to straight-down-the-lane
  minAimX: -1.3,   // leftmost position the ball can be moved to
  maxAimX: 1.3,    // rightmost position the ball can be moved to
  aimStep: 0.15,   // how far one key press moves the ball
  angleStep: degrees_to_radians(2),  // how many degrees one key press rotates the aim
  maxAimAngle: degrees_to_radians(12), // maximum angle either side of straight
  power: 0.05,          // current oscillating power (0–1 range)
  powerDirection: 1,    // +1 = meter going up, -1 = meter going down
  minPower: 0.05,       // meter starts here (avoids zero-speed release)
  maxPower: 1.0,        // meter peaks here
  powerSpeed: 1.4,      // oscillation speed (seconds to sweep full range ≈ 0.67 s)
  ballVelocity: new THREE.Vector3() // current velocity vector used during rolling
};
// SCORING STATE — tracks the full 10-frame game independently of physics

const scoringState = {
  // Which of the 10 frames we are currently playing (0-indexed, so 0–9)
  currentFrame: 0,

  // Which ball within the current frame:
  //   0 = first ball, 1 = second ball, 2 = third ball (10th frame only)
  currentRoll: 0,

  // All deliveries grouped by frame.
  // Frames 0–8 hold 1 entry (strike) or 2 entries (spare/open).
  // Frame 9 holds 2 (open) or 3 (strike/spare bonus) entries.
  frameRolls: [[], [], [], [], [], [], [], [], [], []],

  // How many pins were STANDING when the current roll began.
  // Used to calculate how many pins this specific roll knocked down.
  pinsUpAtRollStart: 10,

  // Countdown (seconds) after the ball stops before we tally the score.
  // This gives falling-pin animations time to finish (~0.33 s per pin at 3 /s).
  resolvingTimer: 0,

  // Guard flag so resolveRoll() fires exactly once per roll,
  // even though the animate() loop runs every frame.
  resolveTriggered: false,

  // Set true after the 10th frame is complete; disables further input.
  gameOver: false,
};

// bowling lane part!!!!!!!!!!!!!!

// builds the static alley base: lane, approach, gutters, pin deck, foul line, walls
function createBowlingLane() {

  // Main lane surface:
  // BoxGeometry(width, height, depth): 3.5 wide × 0.2 tall × 60 deep
  // real lanes are 60 feet long and 3.5 feet wide — units roughly map to feet
  const laneGeometry = new THREE.BoxGeometry(3.5, 0.2, 60);
  const laneMaterial = new THREE.MeshPhongMaterial({
    color: 0xf1c27d,  // warm maple/wood color
    shininess: 110    // high shininess = polished lacquered wood
  });
  const lane = new THREE.Mesh(laneGeometry, laneMaterial);
  // center on X; shift z by -30 so the box spans from z=0 to z=-60
  lane.position.set(0, 0, -30);
  lane.receiveShadow = true; // lane catches shadows from pins and ball
  scene.add(lane);

  // Approach area:
  // where the bowler walks before releasing. slightly wider and darker
  const approachGeometry = new THREE.BoxGeometry(5.2, 0.18, 15);
  const approachMaterial = new THREE.MeshPhongMaterial({
    color: 0xa66f3f, // darker brown , different surface texture than the lane
    shininess: 45
  });
  const approach = new THREE.Mesh(approachGeometry, approachMaterial);
  // z=7.5 → spans from z=0 to z=15
  // y=-0.01 → sits just below lane level so they butt up flush
  approach.position.set(0, -0.01, 7.5);
  approach.receiveShadow = true;
  scene.add(approach);

  // Pin deck:
  // the slightly raised platform at the far end where all 10 pins stand
  const pinDeckGeometry = new THREE.BoxGeometry(4.2, 0.22, 5);
  const pinDeckMaterial = new THREE.MeshPhongMaterial({
    color: 0xb98b5a, // richer wood tone to distinguish it from the lane
    shininess: 70
  });
  const pinDeck = new THREE.Mesh(pinDeckGeometry, pinDeckMaterial);
  // y=0.02 → deck sits just above lane level (a subtle visual lift)
  pinDeck.position.set(0, 0.02, -57.5);
  pinDeck.receiveShadow = true;
  scene.add(pinDeck);

  // Foul line:
  // a bright white stripe stretched across the full approach width at z=0
  // MeshBasicMaterial ignores all lighting , it's always the exact color we set
  const foulLineGeometry = new THREE.BoxGeometry(4.3, 0.04, 0.16);
  const foulLineMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const foulLine = new THREE.Mesh(foulLineGeometry, foulLineMaterial);
  foulLine.position.set(0, 0.13, 0);
  scene.add(foulLine);

  // Gutters:
  // the channels on either side of the lane that catch errant balls
  // y=-0.08 --> lower than the lane surface, forming a slight depression
  const gutterGeometry = new THREE.BoxGeometry(0.55, 0.12, 60);
  const gutterMaterial = new THREE.MeshPhongMaterial({
    color: 0x2a2a2a, // very dark , gutters are typically black rubber/metal
    shininess: 30
  });

  const leftGutter = new THREE.Mesh(gutterGeometry, gutterMaterial);
  leftGutter.position.set(-2.3, -0.08, -30);
  leftGutter.castShadow  = true; // gutters cast shadows onto the lane
  leftGutter.receiveShadow = true;
  scene.add(leftGutter);

  const rightGutter = new THREE.Mesh(gutterGeometry, gutterMaterial);
  rightGutter.position.set(2.3, -0.08, -30);
  rightGutter.castShadow  = true;
  rightGutter.receiveShadow = true;
  scene.add(rightGutter);

  // Side walls:
  // tall panels on both sides that enclose the lane , add vertical depth
  const wallGeometry = new THREE.BoxGeometry(0.15, 2.5, 60);
  const wallMaterial = new THREE.MeshPhongMaterial({
    color: 0x3d2b1a, // dark wood paneling
    shininess: 20
  });

  const leftWall = new THREE.Mesh(wallGeometry, wallMaterial);
  leftWall.position.set(-2.75, 1.0, -30);
  leftWall.castShadow  = true;
  leftWall.receiveShadow = true;
  scene.add(leftWall);

  const rightWall = new THREE.Mesh(wallGeometry, wallMaterial);
  rightWall.position.set(2.75, 1.0, -30);
  rightWall.castShadow  = true;
  rightWall.receiveShadow = true;
  scene.add(rightWall);

  // Back wall:
  // closes off the far end of the alley behind the pin deck
  const backWallGeometry = new THREE.BoxGeometry(6.5, 3.5, 0.2);
  const backWallMaterial = new THREE.MeshPhongMaterial({
    color: 0x2a1e12,
    shininess: 10
  });
  const backWall = new THREE.Mesh(backWallGeometry, backWallMaterial);
  backWall.position.set(0, 1.5, -61);
  backWall.receiveShadow = true;
  scene.add(backWall);
}

// lane markings part!!!!!!!!!

// adds wood board lines, approach dots, and targeting arrows
function createLaneMarkings() {

  // Board lines:
  // thin vertical stripes that simulate individual maple boards
  // real lanes have 39 boards, I used a simplified version for visual effect
  const boardLineMaterial = new THREE.MeshBasicMaterial({ color: 0xc8945a });

  // loop from x=-1.5 to x=1.5 in 0.5-unit steps → 7 lines across the lane
  for (let x = -1.5; x <= 1.5; x += 0.5) {
    const boardLineGeometry = new THREE.BoxGeometry(0.025, 0.01, 60);
    const boardLine = new THREE.Mesh(boardLineGeometry, boardLineMaterial);
    // y=0.125 → just above lane surface (lane top is at y=0.1)
    boardLine.position.set(x, 0.125, -30);
    scene.add(boardLine);
  }

  // Approach dots:
  // two rows of 5 small dots in the approach area
  // bowlers align their stance using these before releasing the ball
  const dotMaterial = new THREE.MeshBasicMaterial({ color: 0x111111 });
  // CylinderGeometry(radiusTop, radiusBottom, height, radialSegments)
  const dotGeometry = new THREE.CylinderGeometry(0.08, 0.08, 0.015, 32);

  const dotRows = [4, 8];                          // z positions on approach area
  const dotXPositions = [-1.2, -0.6, 0, 0.6, 1.2]; // spread evenly across lane width

  for (const z of dotRows) {
    for (const x of dotXPositions) {
      const dot = new THREE.Mesh(dotGeometry, dotMaterial);
      // rotate 90° around X so the flat face of the cylinder faces up
      dot.rotation.x = Math.PI / 2;
      dot.position.set(x, 0.12, z);
      scene.add(dot);
    }
  }

  // Targeting arrows:
  // 7 triangle markers embedded in the lane, 15 units past the foul line
  // bowlers aim at these rather than the pins , theyr closer and easier to track
  const arrowMaterial = new THREE.MeshBasicMaterial({ color: 0x111111 });

  // THREE.Shape lets us draw a 2D path. moveTo sets the pen, lineTo draws edges
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo( 0,     0.65);  // tip pointing toward the pins
  arrowShape.lineTo(-0.22, -0.25);  // bottom-left corner
  arrowShape.lineTo( 0.22, -0.25);  // bottom-right corner
  arrowShape.lineTo( 0,     0.65);  // back to tip (closes the triangle)

  // ShapeGeometry converts the 2D path into flat 3D mesh geometry
  const arrowGeometry = new THREE.ShapeGeometry(arrowShape);
  const arrowXPositions = [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2];

  for (const x of arrowXPositions) {
    const arrow = new THREE.Mesh(arrowGeometry, arrowMaterial);
    // rotate -90° on X so the flat shape lies flush on the lane floor
    arrow.rotation.x = -Math.PI / 2;
    // z=-15 --> 15 units past the foul line, toward the pins
    arrow.position.set(x, 0.17, -15);
    scene.add(arrow);
  }
}

// bowling pins part!!!!!!!!!!!!

// builds one pin from 5 stacked geometries — base, body, neck, stripe, head
// the pinGroup lets us position all pieces together by moving one object
function createSinglePin(x, z) {
  // THREE.Group is an invisible container. moving/rotating it affects all children
  const pinGroup = new THREE.Group();

  // glossy white plastic , regulation pin color
  const whiteMaterial = new THREE.MeshPhongMaterial({
    color: 0xffffff,
    shininess: 80
  });

  // bold red for the regulation stripe band
  const redMaterial = new THREE.MeshPhongMaterial({
    color: 0xc40000,
    shininess: 60
  });

  // Flat base:
  // small cylinder so the pin stands stably on the deck without tipping
  const baseGeometry = new THREE.CylinderGeometry(0.19, 0.23, 0.08, 32);
  const base = new THREE.Mesh(baseGeometry, whiteMaterial);
  base.position.set(0, 0.06, 0); // sits at the very bottom of the pin
  base.castShadow   = true;
  base.receiveShadow = true;
  pinGroup.add(base);

  // Wide lower body:
  // a sphere scaled non-uniformly (y=1.6) to stretch it into an oval/belly shape
  // scale.set(x, y, z): y=1.6 makes it 60% taller than wide
  const bodyGeometry = new THREE.SphereGeometry(0.22, 32, 32);
  const body = new THREE.Mesh(bodyGeometry, whiteMaterial);
  body.scale.set(1.0, 1.6, 1.0);
  body.position.set(0, 0.38, 0);
  body.castShadow   = true;
  body.receiveShadow = true;
  pinGroup.add(body);

  // Narrow neck:
  // CylinderGeometry(topRadius, bottomRadius, height, segments)
  // tapers slightly from bottom (0.15) to top (0.11) for the classic pin silhouette
  const neckGeometry = new THREE.CylinderGeometry(0.11, 0.15, 0.55, 32);
  const neck = new THREE.Mesh(neckGeometry, whiteMaterial);
  neck.position.set(0, 0.78, 0);
  neck.castShadow   = true;
  neck.receiveShadow = true;
  pinGroup.add(neck);

  // Red stripe:
  // a thin ring around the upper neck , the regulation "belly band" marking
  const stripeGeometry = new THREE.CylinderGeometry(0.126, 0.142, 0.08, 32);
  const stripe = new THREE.Mesh(stripeGeometry, redMaterial);
  stripe.position.set(0, 1.00, 0); // placed at the junction of neck and head
  stripe.castShadow   = true;
  stripe.receiveShadow = true;
  pinGroup.add(stripe);

  // Rounded head:
  // small sphere at the very top of the pin
  const topGeometry = new THREE.SphereGeometry(0.13, 32, 32);
  const top = new THREE.Mesh(topGeometry, whiteMaterial);
  top.position.set(0, 1.18, 0);
  top.castShadow   = true;
  top.receiveShadow = true;
  pinGroup.add(top);

  // position the whole group so its base rests on the pin deck surface
  // y=0.12 lifts it above the deck (deck top is at y ≈ 0.12)
  pinGroup.position.set(x, 0.12, z);
  scene.add(pinGroup);

  // store pin state so HW06 can detect hits and animate falling
  pins.push({
    group: pinGroup,
    startPosition: new THREE.Vector3(x, 0.12, z),
    standing: true,   // true = upright and hittable
    falling: false,   // true = topple animation in progress
    down: false,      // true = flat on deck (animation finished)
    fallProgress: 0,  // 0→1 drives the rotation from upright to flat
    fallAxis: new THREE.Vector3(1, 0, 0) // axis around which the pin rotates when hit
  });
}

// places all 10 pins in the standard 1-2-3-4 triangular formation
// rows are spaced 0.866 units apart (equilateral triangle geometry — sin(60°) × 1.0)
function createPins() {
  const pinPositions = [
    // row 1 — head pin (closest to bowler)
    [ 0.0,  -57.000],
    // row 2
    [-0.5,  -57.866],
    [ 0.5,  -57.866],
    // row 3
    [-1.0,  -58.732],
    [ 0.0,  -58.732],
    [ 1.0,  -58.732],
    // row 4 — back row (farthest from bowler)
    [-1.5,  -59.598],
    [-0.5,  -59.598],
    [ 0.5,  -59.598],
    [ 1.5,  -59.598]
  ];

  // Destructure each [x, z] pair and pass it to createSinglePin
  for (const [x, z] of pinPositions) {
    createSinglePin(x, z);
  }
}

// bowling ball part!!!!!!!

// creates a static, glossy pink bowling ball with three finger holes on the approach
// now it is a Group, so the ball and its holes move together during HW06 gameplay
function createBowlingBall() {
  // group holds the visible sphere and all 3 holes as one movable object
  bowlingBall = new THREE.Group();

  // high shininess (160) + white specular = glassy resin appearance
  const ballMaterial = new THREE.MeshPhongMaterial({
    color: 0xff4fa3,
    shininess: 160,
    specular: 0xffffff
  });

  // actual pink bowling ball surface
  const ballGeometry = new THREE.SphereGeometry(ballRadius, 64, 64);
  const ballMesh = new THREE.Mesh(ballGeometry, ballMaterial);
  ballMesh.castShadow = true;
  ballMesh.receiveShadow = true;
  bowlingBall.add(ballMesh);

  // Finger holes:
  // small dark flattened spheres attached to the ball group
  const holeMaterial = new THREE.MeshPhongMaterial({
    color: 0x111111,
    shininess: 10
  });

  const holeGeometry = new THREE.SphereGeometry(0.07, 32, 32);

  // local positions on the ball surface, not world positions
  const holePositions = [
    [-0.11, 0.17, 0.41],
    [ 0.11, 0.17, 0.41],
    [ 0.00, 0.02, 0.43]
  ];

  for (const [x, y, z] of holePositions) {
    const hole = new THREE.Mesh(holeGeometry, holeMaterial);

    if (y > 0.10) {
      // two finger holes are slightly smaller
      hole.scale.set(0.85, 0.85, 0.3);
    } else {
      // thumb hole is slightly larger
      hole.scale.set(1.0, 1.0, 0.3);
    }

    hole.position.set(x, y, z);
    bowlingBall.add(hole);
  }

  // centered on the approach area
  bowlingBall.position.set(0, ballRadius + 0.09, 5.5);
  scene.add(bowlingBall);
}

// bonus part for ball return track!!!!!!!!

// a mechanical ball return trough running alongside the right gutter
// our bonus addition , it adds realism to the alley scene
function createBallReturn() {
  // Trough body:
  // narrow channel running the full lane length, just outside the right wall
  const troughGeometry = new THREE.BoxGeometry(0.4, 0.15, 58);
  const troughMaterial = new THREE.MeshPhongMaterial({
    color: 0x1c1c1c,
    shininess: 60
  });
  const trough = new THREE.Mesh(troughGeometry, troughMaterial);
  trough.position.set(3.35, -0.15, -29);
  trough.castShadow   = true;
  trough.receiveShadow = true;
  scene.add(trough);

  // Metal rails:
  // two thin cylinders inside the trough , the ball rolls along these rails
  const railMaterial = new THREE.MeshPhongMaterial({
    color: 0x888888,
    shininess: 120 // shiny metal finish
  });
  const railGeometry = new THREE.CylinderGeometry(0.03, 0.03, 58, 16);

  // place one rail on each side of the trough center
  for (const xOffset of [-0.1, 0.1]) {
    const rail = new THREE.Mesh(railGeometry, railMaterial);
    // rotate the cylinder 90° on X so it runs along the Z axis (lane length)
    rail.rotation.x = Math.PI / 2;
    rail.position.set(3.35 + xOffset, -0.06, -29);
    rail.castShadow = true;
    scene.add(rail);
  }
}

// bonus part for overhead scoring display!!!!!

// a flat screen mounted above the approach area
function createOverheadDisplay() {
  // Screen bezel:
  const bezelGeometry = new THREE.BoxGeometry(4.3, 1.9, 0.06);
  const bezelMaterial = new THREE.MeshPhongMaterial({
    color: 0x111111,
    shininess: 40
  });
  const bezel = new THREE.Mesh(bezelGeometry, bezelMaterial);
  bezel.position.set(0, 4.5, -2.04); // behind the screen so the frame peeks out
  scene.add(bezel);

  // Screen face:
  // emissive: 0x003366 adds a self-lit blue glow independent of scene lighting
  // emissiveIntensity: 0.4 keeps the glow subtle — not blinding
  const screenGeometry = new THREE.BoxGeometry(4.0, 1.6, 0.08);
  const screenMaterial = new THREE.MeshPhongMaterial({
    color: 0x001122,
    emissive: 0x003366,
    emissiveIntensity: 0.4,
    shininess: 80
  });
  const screen = new THREE.Mesh(screenGeometry, screenMaterial);
  screen.position.set(0, 4.5, -2);
  screen.castShadow = true;
  scene.add(screen);

  // Mount arm:
  // vertical cylinder connecting the screen to the overhead structure
  const armGeometry = new THREE.CylinderGeometry(0.06, 0.06, 1.5, 16);
  const armMaterial = new THREE.MeshPhongMaterial({ color: 0x333333, shininess: 60 });
  const arm = new THREE.Mesh(armGeometry, armMaterial);
  arm.position.set(0, 5.7, -2);
  scene.add(arm);

  // Screen glow:
  // soft blue-white point light in front of the screen, simulating the screen's glow
  // spilling onto nearby surfaces
  const displayLight = new THREE.PointLight(0x4488ff, 0.3, 8);
  displayLight.position.set(0, 4.5, -1.5);
  scene.add(displayLight);
}

// building the scene part!!!!!
createBowlingLane();
createLaneMarkings();
createPins();
createBowlingBall();
createBallReturn();       // bonus
createOverheadDisplay();  // bonus

// camera final position!!!!!

// default "full-lane" view: elevated behind the approach, looking down the lane
// shows the ball, foul line, arrows, lane, and pins all in one frame
// Matrix4.makeTranslation(x, y, z) builds a translation matrix
// camera.applyMatrix4(...) multiplies it into the camera's transform
const cameraTranslate = new THREE.Matrix4();
cameraTranslate.makeTranslation(0, 9, 12);
camera.applyMatrix4(cameraTranslate);

// orbit controls!!!!!

// OrbitControls wraps the camera and lets the user:
//   Left-drag   → rotate orbit
//   Right-drag  → pan
//   Scroll      → zoom
const controls = new OrbitControls(camera, renderer.domElement);

// the orbit pivot point , the camera rotates around this world-space coordinate
// we aim at the mid-lane so orbiting gives a nice full-scene rotation
controls.target.set(0, 0.5, -25);
controls.update(); // apply the target before the first frame renders

let isOrbitEnabled = true;

// camera presets!!!!!

// four pre-planned viewpoints accessible with number keys 1–4
// each preset is { pos: [x,y,z], target: [x,y,z] }
const cameraPresets = [
  // 1 — full lane (default): elevated behind approach, sees the whole alley
  { pos: [0,   9,   12],  target: [0, 0.5, -25] },
  // 2 — pin close-up: low angle facing the pin formation head-on
  { pos: [0,   2,  -50],  target: [0, 0.5, -58] },
  // 3 — ball close-up: low angle right in front of the ball
  { pos: [0,   1.5,  8],  target: [0, 0.5,  5.5] },
  // 4 — side view: from the right wall, looking across the full lane
  { pos: [8,   5,  -30],  target: [0, 0.5, -30] },
];

// moves camera and orbit target to a preset instantly
function applyCameraPreset(index) {
  const preset = cameraPresets[index];
  // spread operator (...) unpacks the array into individual x, y, z arguments
  camera.position.set(...preset.pos);
  controls.target.set(...preset.target);
  // must call update() after manually changing controls.target
  controls.update();
}

// HW06 aiming and power controls part!!!!!!!!!!!!!!

// creates a pink guide line showing the planned launch direction
function createAimGuide() {
  const guideMaterial = new THREE.LineBasicMaterial({ color: 0xff66cc });
  const guideGeometry = new THREE.BufferGeometry();

  aimGuide = new THREE.Line(guideGeometry, guideMaterial);
  scene.add(aimGuide);
  updateAimGuide();
}

// updates the aim guide whenever the ball position or angle changes
function updateAimGuide() {
  if (!aimGuide || !bowlingBall) return;

  // the guide starts at the current ball position (aimX, at foul line height)
  const start = new THREE.Vector3(gameState.aimX, 0.18, 5.5);

  // the end point is 12 units forward in the aimed direction
  // sin(angle) gives the sideways drift; -cos(angle) is the forward direction
  const end = new THREE.Vector3(
      gameState.aimX + Math.sin(gameState.aimAngle) * 12,
      0.18,
      5.5 - Math.cos(gameState.aimAngle) * 12
  );

  aimGuide.geometry.setFromPoints([start, end]);
}

// moves the ball left/right only while in the aiming phase
// direction: -1 = left, +1 = right
function moveAim(direction) {
  if (gameState.phase !== 'aiming') return;

  // clamp within the safe lane width so the ball can't start in a gutter
  gameState.aimX += direction * gameState.aimStep;
  gameState.aimX = Math.max(gameState.minAimX, Math.min(gameState.maxAimX, gameState.aimX));

  // move the visible ball object to match
  bowlingBall.position.x = gameState.aimX;
  updateAimGuide();
}

// rotates the launch angle left/right while in the aiming phase
// direction: -1 = angle left (toward negative x), +1 = angle right
function adjustAimAngle(direction) {
  if (gameState.phase !== 'aiming') return;

  gameState.aimAngle += direction * gameState.angleStep;
  // clamp to ±maxAimAngle so the ball can't be aimed straight sideways
  gameState.aimAngle = Math.max(
      -gameState.maxAimAngle,
      Math.min(gameState.maxAimAngle, gameState.aimAngle)
  );

  updateAimGuide();
}

// creates the visible power meter UI bar and phase label
function createPowerMeter() {
  const meter = document.createElement('div');
  meter.className = 'ui-panel';
  meter.style.right = '20px';
  meter.style.bottom = '20px';
  meter.style.width = '220px';

  meter.innerHTML = `
    <h3>Power</h3>
    <div style="height:16px; background:rgba(255,255,255,0.12); border-radius:8px; overflow:hidden;">
      <div id="power-meter-fill" style="height:100%; width:25%; background:#ff4fa3;"></div>
    </div>
    <div id="game-phase-text" style="margin-top:8px; font-size:12px; color:#aac0ff;">Frame 1 — 1st ball — Aiming</div>
  `;

  document.body.appendChild(meter);
  powerMeterFill = document.getElementById('power-meter-fill');
  phaseText = document.getElementById('game-phase-text');
}

// animates the power meter bar sweeping back and forth
// only active during the 'power' phase (Space pressed once, not yet released)
function updatePowerMeter(deltaTime) {
  if (gameState.phase !== 'power') return;

  // advance power by speed × direction × elapsed time
  gameState.power += gameState.powerDirection * gameState.powerSpeed * deltaTime;

  // reverse direction at both ends to create the oscillation
  if (gameState.power >= gameState.maxPower) {
    gameState.power = gameState.maxPower;
    gameState.powerDirection = -1; // start going down
  }

  if (gameState.power <= gameState.minPower) {
    gameState.power = gameState.minPower;
    gameState.powerDirection = 1;  // start going up
  }

  // update the CSS width of the fill bar (0–100%)
  powerMeterFill.style.width = `${gameState.power * 100}%`;
}

// handles the two-stage Space bar interaction:
//   first press  --> start the oscillating power meter
//   second press --> lock power and release the ball
function handleSpacePress() {
  // first Space: transition from aiming to power-selection
  if (gameState.phase === 'aiming') {
    gameState.phase = 'power';
    gameState.power = gameState.minPower;   // meter always starts at the bottom
    gameState.powerDirection = 1;           // and sweeps upward first
    phaseText.textContent = 'Choose power — Space to release!';
    return;
  }

  // second Space: lock the power and launch the ball
  if (gameState.phase === 'power') {
    // speed ranges from 4 (minPower) to 28 (maxPower) units/second
    // this gives a noticeable range between a light tap and a full-power throw
    const speed = 4 + gameState.power * 24;

    // decompose the speed into X and Z components using the aim angle
    // sin(angle) gives the lateral offset; -cos(angle) gives the forward direction
    gameState.ballVelocity.set(
        Math.sin(gameState.aimAngle) * speed, // lateral (left/right drift)
        0,                                     // no vertical velocity (flat floor)
        -Math.cos(gameState.aimAngle) * speed  // forward (toward pins, negative Z)
    );

    gameState.phase = 'rolling';
    aimGuide.visible = false; // hide the aim guide once the ball is in motion
    phaseText.textContent = 'Rolling…';
  }
}

// UI framework!!!!!!

// inject shared CSS for all overlay panels into the document <head>
const style = document.createElement('style');
style.textContent = `
  /* Shared panel base style */
  .ui-panel {
    position: absolute;
    background: rgba(10, 10, 30, 0.82);
    color: #e8e8f0;
    font-family: 'Arial', sans-serif;
    font-size: 14px;
    border: 1px solid rgba(100, 130, 200, 0.35);
    border-radius: 8px;
    padding: 12px 16px;
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5);
    /* pointer-events: none means mouse clicks pass through the panel to the canvas */
    pointer-events: none;
  }
  .ui-panel h3 {
    margin: 0 0 8px 0;
    font-size: 13px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #88aaff;
    border-bottom: 1px solid rgba(100, 130, 200, 0.25);
    padding-bottom: 6px;
  }

  /* ── Scorecard ── */
  /* Centered horizontally at the top of the screen */
  #scorecard-container {
    top: 16px;
    left: 50%;
    transform: translateX(-50%); /* shift left by half own width to truly center */
    width: 640px;
  }
  .scorecard-frames {
    display: flex;
    gap: 4px;
  }
  /* One flex cell per bowling frame */
  .frame-cell {
    flex: 1;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(100, 130, 200, 0.2);
    border-radius: 4px;
    min-height: 50px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    padding: 4px 2px;
  }
  /* The 10th frame is wider — it can have 3 deliveries */
  .frame-cell.tenth { flex: 1.4; }
  /* Roll result boxes inside each frame */
  .roll-boxes {
    display: flex;
    gap: 2px;
    margin-bottom: 2px;
  }
  .roll-box {
    width: 18px;
    height: 16px;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(150, 170, 220, 0.3);
    border-radius: 2px;
    font-size: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #ddeeff;
  }
  /* Frame number label beneath the roll boxes */
  .frame-label {
    font-size: 9px;
    color: #6680cc;
    margin-top: 2px;
  }
  /* Cumulative score area */
  .frame-score {
    font-size: 11px;
    color: #aac0ff;
    min-height: 14px;
  }

  /* ── Controls panel ── */
  #controls-container {
    bottom: 20px;
    left: 20px;
    min-width: 230px;
  }
  .control-row {
    display: flex;
    gap: 10px;
    align-items: center;
    margin: 5px 0;
    font-size: 13px;
  }
  /* Keyboard key visual badge */
  .key-badge {
    display: inline-block;
    background: rgba(80, 100, 180, 0.4);
    border: 1px solid rgba(100, 130, 220, 0.5);
    border-radius: 4px;
    padding: 1px 7px;
    font-family: monospace;
    font-size: 12px;
    color: #ccd8ff;
    min-width: 22px;
    text-align: center;
  }
`;
document.head.appendChild(style);

// scorecard container!!!!
// 10 frames, each with 2 roll boxes (3 for the 10th frame)
// values intentionally blank — updateScorecard() fills them in
const scorecardContainer = document.createElement('div');
scorecardContainer.id = 'scorecard-container';
scorecardContainer.className = 'ui-panel';

let framesHTML = '<h3>Scorecard</h3><div class="scorecard-frames">';
for (let f = 1; f <= 10; f++) {
  const isTenth = f === 10;
  // template literals (backtick strings) allow embedded expressions with ${}
  framesHTML += `
    <div class="frame-cell${isTenth ? ' tenth' : ''}">
      <div class="roll-boxes">
        <div class="roll-box"></div>
        <div class="roll-box"></div>
        ${isTenth ? '<div class="roll-box"></div>' : ''}
      </div>
      <div class="frame-score"></div>
      <div class="frame-label">F${f}</div>
    </div>`;
}
framesHTML += '</div>';
scorecardContainer.innerHTML = framesHTML;
document.body.appendChild(scorecardContainer);

// controls panel!!!!!!!!
// lists every keyboard shortcut and mouse interaction
const controlsContainer = document.createElement('div');
controlsContainer.id = 'controls-container';
controlsContainer.className = 'ui-panel';
controlsContainer.innerHTML = `
  <h3>Controls</h3>
  <div class="control-row"><span class="key-badge">O</span> Toggle orbit camera</div>
  <div class="control-row"><span class="key-badge">1</span> Full lane view</div>
  <div class="control-row"><span class="key-badge">2</span> Pin close-up</div>
  <div class="control-row"><span class="key-badge">3</span> Ball close-up</div>
  <div class="control-row"><span class="key-badge">4</span> Side view</div>
  <div class="control-row" style="margin-top:6px; font-size:11px; color:#6680cc;">
    🖱 Drag &nbsp;·&nbsp; Scroll &nbsp;·&nbsp; Right-drag
  </div>
  <div class="control-row"><span class="key-badge">← →</span> Move ball</div>
  <div class="control-row"><span class="key-badge">↑ ↓</span> Aim angle</div>
  <div class="control-row"><span class="key-badge">Space</span> Power / Release</div>
  <div class="control-row"><span class="key-badge">R</span> New game</div>
`;
document.body.appendChild(controlsContainer);

// create HW06 UI elements after the page loads
createPowerMeter();
createAimGuide();

// key handler!!!!!!!
function handleKeyDown(e) {

  // prevent arrow keys and space from scrolling the browser page
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
    e.preventDefault();
  }

  // 'o' / 'O' → toggle mouse orbit on/off (works in any phase)
  if (e.key === 'o' || e.key === 'O') {
    isOrbitEnabled = !isOrbitEnabled;
  }

  // keys '1'–'4' --> jump to a camera preset (works any time)
  if (e.key >= '1' && e.key <= '4') {
    applyCameraPreset(parseInt(e.key) - 1);
  }

  // 'r' / 'R' --> start a completely fresh game (resets score, pins, and ball)
  if (e.key === 'r' || e.key === 'R') {
    startNewGame();
    return; // no other keys should fire on the same press
  }

  // gam over: ignore all gameplay keys
  if (scoringState.gameOver) return;

  // move bowling ball left/right along the foul line (aiming phase only)
  if (e.key === 'ArrowLeft')  moveAim(-1);
  if (e.key === 'ArrowRight') moveAim(1);

  // rotate the launch direction (aiming phase only)
  // Up arrow = angle left (toward negative X), Down arrow = angle right
  if (e.key === 'ArrowUp')   adjustAimAngle(-1);
  if (e.key === 'ArrowDown') adjustAimAngle(1);

  // start the power meter (first press) then release the ball (second press)
  if (e.code === 'Space') {
    handleSpacePress();
  }
}

document.addEventListener('keydown', handleKeyDown);

// PIN COLLISION AND TOPPLING

// Triggers the topple animation for a single pin that has just been hit.
// impactDirection: a normalised THREE.Vector3 pointing FROM the pin TO the ball
//   (used to determine which way the pin should fall)
function knockDownPin(pin, impactDirection) {
  // ignore pins that are already falling or have already fallen
  if (!pin.standing || pin.falling || pin.down) return;

  // transition the pin out of the 'standing' state
  pin.standing = false;
  pin.falling  = true;
  pin.fallProgress = 0; // animation starts at 0 (upright) and goes to 1 (flat)

  // the pin should fall AWAY from the impact, so the rotation axis is perpendicular
  // to the impact direction in the horizontal plane:
  //   impact = (ix, 0, iz)  -->  axis = (iz, 0, -ix)  (rotated 90° in XZ)
  pin.fallAxis.set(impactDirection.z, 0, -impactDirection.x).normalize();

  // fallback: if the axis came out as zero-length (edge case), use a default
  if (pin.fallAxis.length() === 0) {
    pin.fallAxis.set(1, 0, 0);
  }
}

// Each frame: checks if the rolling ball is close enough to any standing pin
// to count as a collision. Uses a simple horizontal distance test (sphere vs cylinder).
function checkBallPinCollisions() {
  // ball center to pin axis must be less than (ballRadius + pinRadius) to collide
  // 0.23 approximates the widest radius of the pin belly
  const collisionDistance = ballRadius + 0.23;

  for (const pin of pins) {
    if (!pin.standing) continue; // skip already-hit pins

    // horizontal-only distance (Y is ignored ball and pin are always near the floor)
    const dx = bowlingBall.position.x - pin.group.position.x;
    const dz = bowlingBall.position.z - pin.group.position.z;
    const distance = Math.sqrt(dx * dx + dz * dz);

    if (distance < collisionDistance) {
      // compute normalised direction from pin to ball (= direction of impact)
      const impactDirection = new THREE.Vector3(dx, 0, dz).normalize();
      knockDownPin(pin, impactDirection);

      // slight speed reduction per pin hit realistic energy transfer
      gameState.ballVelocity.multiplyScalar(0.88);
    }
  }
}

// Once a pin starts falling, check if it's sweeping close enough to knock
// its neighbours. This creates the cascade / chain-reaction effect.
function checkPinToPinPropagation(fallingPin) {
  // a falling pin can hit a neighbour if their centres are within 0.95 units
  // (standard pin spacing is 1 unit centre tocentre in this scene)
  const propagationDistance = 0.95;

  for (const otherPin of pins) {
    if (!otherPin.standing) continue;

    const dx = fallingPin.group.position.x - otherPin.group.position.x;
    const dz = fallingPin.group.position.z - otherPin.group.position.z;
    const distance = Math.sqrt(dx * dx + dz * dz);

    if (distance < propagationDistance) {
      const impactDirection = new THREE.Vector3(dx, 0, dz).normalize();
      knockDownPin(otherPin, impactDirection);
    }
  }
}

// Advances each falling pin's rotation animation.
// Called every frame during the animate() loop.
function updateFallingPins(deltaTime) {
  for (const pin of pins) {
    if (!pin.falling) continue;

    // increment 0→1 at a rate of 3 per second --> full fall in 0.33 s
    pin.fallProgress += deltaTime * 3.0;

    // map fallProgress (0–1) to a rotation of 0–90° (= π/2 radians)
    const angle = Math.min(pin.fallProgress, 1) * (Math.PI / 2);
    pin.group.quaternion.setFromAxisAngle(pin.fallAxis, angle);

    // while the pin is in motion it can knock neighbours
    checkPinToPinPropagation(pin);

    // once fallProgress reaches 1, the pin is flat mark it as fully down
    if (pin.fallProgress >= 1) {
      pin.falling = false;
      pin.down    = true;
    }
  }
}

// Each frame during the 'rolling' phase: moves the ball, applies friction,
// and detects when the roll should end (gutter, pin deck, or ball stopped).
function updateBallPhysics(deltaTime) {
  if (gameState.phase !== 'rolling') return;

  //Position integration
  // new position = old position + velocity × deltaTime  (Euler integration)
  bowlingBall.position.add(
      gameState.ballVelocity.clone().multiplyScalar(deltaTime)
  );

  // check for collisions with standing pins
  checkBallPinCollisions();

  // Visual spin
  // rotate the ball around its X axis proportional to forward speed and radius
  // faster ball or smaller radius → more revolutions per unit distance
  const forwardSpeed = Math.abs(gameState.ballVelocity.z);
  bowlingBall.rotation.x -= (forwardSpeed / ballRadius) * deltaTime;

  // Friction
  // multiply speed by a factor slightly below 1.0 each frame so the ball
  // gradually slows down, but not so fast that it stops short of the pins
  const friction = Math.pow(0.995, deltaTime * 60);
  gameState.ballVelocity.multiplyScalar(friction);

  // Gutter detection
  // Lane half-width is 1.75 units, but the ball has a radius of 0.45.
  // Once the ball CENTRE crosses this threshold, the ball edge has left the lane.
  const safeLaneHalfWidth = 1.75 - ballRadius;

  if (Math.abs(bowlingBall.position.x) > safeLaneHalfWidth) {
    gameState.phase = 'resolving'; // triggers scoring after a short delay
    gameState.ballVelocity.set(0, 0, 0);

    // snap the ball into the visible gutter channel so it's clear what happened
    const gutterX = bowlingBall.position.x > 0 ? 2.3 : -2.3;
    bowlingBall.position.x = gutterX;
    bowlingBall.position.y = ballRadius - 0.18; // sits low in the trough

    phaseText.textContent = 'Gutter ball!';
    return;
  }

  // Reached pin deck / end of lane
  if (bowlingBall.position.z <= -60) {
    gameState.phase = 'resolving';
    gameState.ballVelocity.set(0, 0, 0);
    phaseText.textContent = 'Roll finished — counting pins…';
    return;
  }

  //Ball effectively stoppeed
  // if the ball slows below 0.08 units/s it's done rolling
  if (gameState.ballVelocity.length() < 0.08) {
    gameState.phase = 'resolving';
    gameState.ballVelocity.set(0, 0, 0);
    phaseText.textContent = 'Ball stopped — counting pins…';
  }
}
// PIN MANAGEMENT HELPERS

// Restores all 10 pins to their original upright positions and resets their state.
// Called between frames (after a strike) and at the start of a new game.
function resetPinsOnly() {
  for (const pin of pins) {
    // move the group back to its original XYZ (stored when the pin was created)
    pin.group.position.copy(pin.startPosition);

    // clear any accumulated rotation from toppling — reset to upright
    pin.group.rotation.set(0, 0, 0);
    pin.group.quaternion.identity(); // also clear quaternion rotation

    // reset all state flags so the pin can be hit again
    pin.standing    = true;
    pin.falling     = false;
    pin.down        = false;
    pin.fallProgress = 0;
  }
}

// Returns how many pins are currently upright (not yet hit, not falling, not down).
// Used at the start and end of each roll to calculate pins knocked this delivery.
function countStandingPins() {
  return pins.filter(pin => pin.standing).length;
}
// BALL RESET

// Returns the bowling ball to the approach area ready for the next roll.
// Keeps the player's current X (lane) position so they don't have to re-aim
// from scratch, but resets the angle and power for fairness.
function resetBallToApproach() {
  // clear velocity and spin
  gameState.ballVelocity.set(0, 0, 0);
  bowlingBall.rotation.set(0, 0, 0);

  // reset angle to straight ahead (player can re-adjust before releasing)
  gameState.aimAngle = 0;

  // reset power meter back to minimum so the oscillation is always fresh
  gameState.power         = gameState.minPower;
  gameState.powerDirection = 1;
  powerMeterFill.style.width = `${gameState.minPower * 100}%`;

  // re-position the ball at the foul line, keeping the current aimX
  bowlingBall.position.set(gameState.aimX, ballRadius + 0.09, 5.5);

  // show the aim guide again so the player can aim the next delivery
  if (aimGuide) aimGuide.visible = true;
  updateAimGuide();
}

// SCORING CALCULATION

// Converts a raw pin count into the standard bowling notation symbol:
//   isStrike  --> 'X'   (caller must pass true when appropriate)
//   count = 0 --> '-'   (no pins knocked)
//   otherwise --> the number as a string
function deliverySymbol(count, isStrike = false) {
  if (isStrike) return 'X';
  if (count === 0) return '-';
  return String(count);
}

// Computes the cumulative (running) score after each frame, following the
// official ten-pin bowling rules:
//
//   Strike (frame 1–9):  10 + next TWO deliveries
//   Spare  (frame 1–9):  10 + next ONE delivery
//   Open   (frame 1–9):  sum of both balls in the frame
//   10th frame:          simply add up all balls thrown (2 or 3), no bonus
//
// Returns an array of up to 10 values; a frame's entry is null if the score
// cannot yet be calculated (bonus balls haven't been thrown yet).
function calculateFrameScores() {
  // Flatten frameRolls into a single delivery sequence.
  // A strike frame (1–9) contributes only 1 entry, a spare/open contributes 2.
  // Example: [[7,2],[10],[6,4],...].flat() → [7, 2, 10, 6, 4, ...]
  const allRolls = scoringState.frameRolls.flat();

  const frameScores = []; // cumulative total after each frame (null = pending)
  let rollIdx    = 0;     // current read position in the flat delivery list
  let cumulative = 0;     // running total

  for (let f = 0; f < 10; f++) {
    const fr = scoringState.frameRolls[f]; // shorthand for this frame's deliveries

    // frames not yet started — stop here; no more scores to show
    if (fr.length === 0) break;

    if (f < 9) {
      // Frames 1–9
      if (fr[0] === 10) {
        // STRIKE: value is 10 plus the NEXT two deliveries (in any future frame)
        const b1 = allRolls[rollIdx + 1] ?? null; // first bonus ball
        const b2 = allRolls[rollIdx + 2] ?? null; // second bonus ball
        if (b1 !== null && b2 !== null) {
          cumulative += 10 + b1 + b2;
          frameScores.push(cumulative);
        } else {
          // bonus balls haven't been thrown yet — show nothing for this frame
          // and stop: all subsequent cumulative totals are also indeterminate
          frameScores.push(null);
          break;
        }
        rollIdx += 1; // a strike uses just one slot in the flat delivery list

      } else if (fr.length >= 2 && fr[0] + fr[1] === 10) {
        // SPARE: value is 10 plus the NEXT one delivery
        const bonus = allRolls[rollIdx + 2] ?? null;
        if (bonus !== null) {
          cumulative += 10 + bonus;
          frameScores.push(cumulative);
        } else {
          frameScores.push(null);
          break;
        }
        rollIdx += 2; // spare uses two slots

      } else if (fr.length >= 2) {
        // OPEN FRAME: just the two ball counts added together
        cumulative += fr[0] + fr[1];
        frameScores.push(cumulative);
        rollIdx += 2;

      } else {
        // First ball thrown, not a strike, second ball not yet bowled
        frameScores.push(null);
        break; // can't continue until this frame is complete
      }

    } else {
      // 10th frame
      // The 10th frame simply sums ALL deliveries (2 or 3).
      // No bonus beyond the balls actually thrown in this frame.
      if (fr.length >= 2) {
        cumulative += fr.reduce((sum, p) => sum + p, 0);
        frameScores.push(cumulative);
      } else {
        frameScores.push(null);
      }
      break; // always stop after the 10th frame
    }
  }

  return frameScores;
}
// SCORECARD DISPLAY

// Rebuilds the on-screen scorecard HTML from the current scoringState.
// Called after every delivery resolves and at the start of a new game.
function updateScorecard() {
  // grab every frame cell in document order (matches our frameRolls[0–9])
  const frameCells  = document.querySelectorAll('.frame-cell');
  const frameScores = calculateFrameScores(); // cumulative totals (may contain nulls)

  frameCells.forEach((cell, f) => {
    const rollBoxes = cell.querySelectorAll('.roll-box');
    const scoreDiv  = cell.querySelector('.frame-score');
    const fr        = scoringState.frameRolls[f]; // deliveries for this frame

    // Roll symbols
    if (f < 9) {
      // Frames 1–9
      if (fr.length === 0) {
        // Frame not yet reached — leave boxes blank
        rollBoxes[0].textContent = '';
        rollBoxes[1].textContent = '';

      } else if (fr[0] === 10) {
        // Strike: conventional notation leaves the first box empty and puts X second
        rollBoxes[0].textContent = '';
        rollBoxes[1].textContent = 'X';

      } else if (fr.length >= 2) {
        // Both balls thrown — show first ball count and spare '/' if applicable
        rollBoxes[0].textContent = deliverySymbol(fr[0]);
        // if the two balls together knocked all remaining pins, that's a spare
        rollBoxes[1].textContent = (fr[0] + fr[1] === 10) ? '/' : deliverySymbol(fr[1]);

      } else {
        // Only first ball thrown so far (frame in progress)
        rollBoxes[0].textContent = deliverySymbol(fr[0]);
        rollBoxes[1].textContent = '';
      }

    } else {
      // 10th frame (3 boxes)
      // The 10th frame display has its own rules:
      //   - Each strike is always shown as 'X' regardless of position
      //   - Spare '/' only applies to consecutive balls when the first wasn't a strike
      const symbols = [];

      if (fr.length > 0) {
        // First ball of the 10th frame
        symbols.push(deliverySymbol(fr[0], fr[0] === 10));
      }

      if (fr.length > 1) {
        if (fr[0] === 10) {
          // First was a strike: second ball is on a fresh set, can be any value
          symbols.push(deliverySymbol(fr[1], fr[1] === 10));
        } else {
          // First wasn't a strike: spare check across both balls
          symbols.push((fr[0] + fr[1] === 10) ? '/' : deliverySymbol(fr[1]));
        }
      }

      if (fr.length > 2) {
        const r0 = fr[0], r1 = fr[1], r2 = fr[2];
        if (r0 === 10 && r1 === 10) {
          // Two consecutive strikes: third ball is also on a fresh set
          symbols.push(deliverySymbol(r2, r2 === 10));
        } else if (r0 === 10 && r1 + r2 === 10) {
          // Strike then spare on balls 2+3
          symbols.push('/');
        } else {
          // Catch-all: spare bonus ball after non-strike first ball, or open 10th
          symbols.push(deliverySymbol(r2, r2 === 10));
        }
      }

      // write the symbols into the three roll boxes (empty string if not yet thrown)
      for (let i = 0; i < 3; i++) {
        rollBoxes[i].textContent = symbols[i] ?? '';
      }
    }

    //Cumulative score
    // only show a number once the score for this frame can be fully calculated
    scoreDiv.textContent = (frameScores[f] != null) ? String(frameScores[f]) : '';
  });
}

// ROLL RESOLUTION AND GAME FLOW

// Called once (after the resolving timer expires) to:
//   1. Count pins knocked in this delivery
//   2. Record it in frameRolls
//   3. Refresh the scorecard display
//   4. Decide what comes next (next ball, next frame, or game over)
function resolveRoll() {
  // How many pins are still standing right now
  const nowStanding = countStandingPins();

  // Pins knocked = (standing at start of this roll) − (standing now)
  // pinsUpAtRollStart was set either at game start (10) or by advanceToNextRollOrFrame
  const pinsKnockedThisRoll = scoringState.pinsUpAtRollStart - nowStanding;

  // append this delivery to the current frame's record
  scoringState.frameRolls[scoringState.currentFrame].push(pinsKnockedThisRoll);

  // refresh the on-screen scorecard with the new data
  updateScorecard();

  // advance to the next roll or frame (or end the game)
  advanceToNextRollOrFrame(pinsKnockedThisRoll, nowStanding);
}

// Determines what happens after a delivery is scored:
//   - advance to the second ball of the same frame, OR
//   - advance to the next frame (resetting pins), OR
//   - handle the special 10th-frame rules, OR
//   - end the game
//
// pinsKnockedThisRoll: how many pins this delivery knocked
// pinsNowStanding:     how many remain upright after this delivery
function advanceToNextRollOrFrame(pinsKnockedThisRoll, pinsNowStanding) {
  const frame = scoringState.currentFrame;
  const roll  = scoringState.currentRoll;

  if (frame < 9) {
    // Frames 1–9 (0-indexed 0–8)
    if (roll === 0 && pinsKnockedThisRoll === 10) {
      // STRIKE on the first ball → skip second ball, jump to next frame
      scoringState.currentFrame++;
      scoringState.currentRoll = 0;
      resetPinsOnly();                     // fresh set of 10 for the next frame
      scoringState.pinsUpAtRollStart = 10; // next roll starts with all 10 up

    } else if (roll === 0) {
      // First ball, not a strike → stay in this frame for the second ball
      // Leave the surviving pins in place (don't reset them)
      scoringState.currentRoll = 1;
      scoringState.pinsUpAtRollStart = pinsNowStanding; // only these are hittable now

    } else {
      // Second ball of an ordinary frame → move to next frame, reset pins
      scoringState.currentFrame++;
      scoringState.currentRoll = 0;
      resetPinsOnly();
      scoringState.pinsUpAtRollStart = 10;
    }

  } else {
    //10th frame (index 9) — special multi-ball rules
    if (roll === 0) {
      if (pinsKnockedThisRoll === 10) {
        // Strike: earn a fresh set of 10 pins for the second ball
        scoringState.currentRoll = 1;
        resetPinsOnly();
        scoringState.pinsUpAtRollStart = 10;
      } else {
        // Not a strike: leave remaining pins for the second ball
        scoringState.currentRoll = 1;
        scoringState.pinsUpAtRollStart = pinsNowStanding;
      }

    } else if (roll === 1) {
      // Decide whether there's a bonus third ball
      const firstBall  = scoringState.frameRolls[9][0]; // first delivery of 10th
      const secondBall = pinsKnockedThisRoll;            // the delivery just scored

      if (firstBall === 10) {
        // First was a strike → always awarded a third ball
        scoringState.currentRoll = 2;
        if (secondBall === 10) {
          // Second was also a strike → fresh 10 pins for the third ball
          resetPinsOnly();
          scoringState.pinsUpAtRollStart = 10;
        } else {
          // Second was not a strike → third ball on remaining pins
          scoringState.pinsUpAtRollStart = pinsNowStanding;
        }

      } else if (firstBall + secondBall === 10) {
        // Spare across balls 1 and 2 --> awarded a third ball with a fresh rack
        scoringState.currentRoll = 2;
        resetPinsOnly();
        scoringState.pinsUpAtRollStart = 10;

      } else {
        // Open frame in the 10th (didn't get all 10 in two balls) → game over
        scoringState.gameOver = true;
      }

    } else {
      // Third ball of the 10th frame --> game over regardless of result
      scoringState.gameOver = true;
    }
  }

  // After the last frame: display result and stop
  if (scoringState.gameOver) {
    updateScorecard(); // make sure the final frame is shown

    // calculate the final cumulative total to display
    const scores     = calculateFrameScores();
    const finalScore = scores[scores.length - 1] ?? 0;

    // determine the flavour message based on the score
    let message;
    if (finalScore === 300) {
      message = '🏆 Perfect game! 300! Press R to play again';
    } else if (finalScore >= 200) {
      message = `🎳 Game Over! Great game — ${finalScore} pts. Press R to play again`;
    } else {
      message = `🎳 Game Over! Final score: ${finalScore}. Press R to play again`;
    }
    phaseText.textContent = message;
    return; // don't reset the ball — game is done
  }

  // Set up the next delivery
  resetBallToApproach();
  gameState.phase = 'aiming';

  // human-readable labels for the status bar (1-indexed frame, named roll)
  const frameLabel = scoringState.currentFrame + 1;
  const rollLabel  = ['1st ball', '2nd ball', '3rd ball'][scoringState.currentRoll];
  phaseText.textContent = `Frame ${frameLabel} — ${rollLabel} — Aiming`;
}
// NEW GAME / FULL RESET

// Completely resets the game: scoring, pins, ball position, and all UI.
// Bound to the 'R' key — can be pressed at any time, including mid-roll.
function startNewGame() {
  // Reset scoring state
  scoringState.currentFrame       = 0;
  scoringState.currentRoll        = 0;
  // reinitialise frameRolls as 10 empty arrays (one per frame)
  scoringState.frameRolls         = [[], [], [], [], [], [], [], [], [], []];
  scoringState.pinsUpAtRollStart  = 10;  // all 10 pins up for first delivery
  scoringState.resolvingTimer     = 0;
  scoringState.resolveTriggered   = false;
  scoringState.gameOver           = false;

  //Reset game phase and physics
  gameState.phase          = 'aiming';
  gameState.aimX           = 0;         // start centred on the lane
  gameState.aimAngle       = 0;         // straight ahead
  gameState.power          = gameState.minPower;
  gameState.powerDirection = 1;
  gameState.ballVelocity.set(0, 0, 0);

  // Reset ball
  bowlingBall.position.set(0, ballRadius + 0.09, 5.5);
  bowlingBall.rotation.set(0, 0, 0);

  // Reset pins
  resetPinsOnly();

  // Reset UI
  if (aimGuide) aimGuide.visible = true;
  updateAimGuide();
  if (powerMeterFill) powerMeterFill.style.width = `${gameState.minPower * 100}%`;
  if (phaseText) phaseText.textContent = 'Frame 1 — 1st ball — Aiming';

  // redraw the scorecard with all blank cells
  updateScorecard();
}

// Draw the scorecard once at startup to show the blank grid cleanly
updateScorecard();
// ANIMATION LOOP

function animate() {
  // requestAnimationFrame schedules the next call before doing any work —
  // keeps the loop smooth even if a single frame takes longer than expected.
  // The browser also pauses this automatically when the tab is hidden (saves CPU).
  requestAnimationFrame(animate);

  // sync OrbitControls: must be called every frame so the camera smoothly
  // follows mouse input. Respect the enabled flag toggled by 'O'.
  controls.enabled = isOrbitEnabled;
  controls.update();

  // getDelta() returns the time (in seconds) since the last animate() call.
  // Using delta time makes all movement frame-rate-independent.
  const deltaTime = clock.getDelta();

  // oscillate the power bar while the player is choosing power
  updatePowerMeter(deltaTime);

  // move the ball, apply friction, detect gutter / end-of-lane conditions
  updateBallPhysics(deltaTime);

  // advance each falling pin's topple animation
  updateFallingPins(deltaTime);

  // Resolving phase: wait for pins to settle, then score the delivery
  // When the ball stops/gutters, phase becomes 'resolving'.
  // We wait 1.8 seconds before scoring — long enough for every pin topple
  // animation to complete (each falls in 0.33 s at the 3 /s fall speed).
  if (gameState.phase === 'resolving' && !scoringState.gameOver) {
    if (!scoringState.resolveTriggered) {
      // First frame we see 'resolving': arm the countdown
      scoringState.resolveTriggered = true;
      scoringState.resolvingTimer   = 1.8; // seconds
    }

    // count down; when it hits zero, tally the pins and advance the game
    scoringState.resolvingTimer -= deltaTime;
    if (scoringState.resolvingTimer <= 0) {
      scoringState.resolveTriggered = false; // reset guard for the next roll
      resolveRoll();                          // count, record, advance
    }
  }

  // render the scene from the current camera viewpoint
  renderer.render(scene, camera);
}

// kick off the render loop
animate();