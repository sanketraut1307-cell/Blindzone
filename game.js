"use strict";

/* =====================================================================
   BLINDZONE - STEP 2 (AI opponents)
   Arena, player (WASD + mouse aim), camera, responsive layout,
   plus 5 wandering AI enemy robots.
   (No shooting, bullets, damage, health, invisibility or rounds yet.)
   ===================================================================== */

/* ---------- Settings (easy to tweak) ---------- */
const COLORS = {
  background: 0x03060d,
  floor: 0x07111c,
  gridMinor: 0x0e3a4a,
  gridMajor: 0x15596e,
  cyan: 0x00e5ff,
  cyanSoft: 0x7df3ff,
  white: 0xe8fcff,
  robotBody: 0x0b2a3a,
  robotDark: 0x061722,
  enemyDark: 0x2a0b08
};

const ARENA = {
  width: 2000,        // arena size in world pixels
  height: 1400,
  gridSize: 50,       // distance between thin grid lines
  majorEvery: 5       // every 5th line is a brighter line
};

const PLAYER = {
  radius: 26,         // used to keep the robot inside the walls
  maxSpeed: 320,      // pixels per second
  responsiveness: 14, // higher = snappier acceleration / braking
  bodyTurnSpeed: 14   // how fast the robot body rotates (radians per second)
};

const CONTROL = {
  bodyFacesAim: false // false = body turns toward movement, true = body faces the mouse
};

const ENEMY = {
  count: 5,                       // number of AI robots
  radius: 26,                     // body size used for walls and overlap checks
  minSpeed: 90,                   // each enemy gets its own random speed in this range
  maxSpeed: 170,
  responsiveness: 5,              // lower = smoother, floatier movement
  turnSpeed: 7,                   // body rotation speed (radians per second)

  minWanderDistance: 250,         // how far away a new wander target can be
  maxWanderDistance: 700,
  retargetMin: 2.0,               // seconds before an enemy may change its mind
  retargetMax: 5.0,
  pauseChance: 0.35,              // chance to stop and "look around" after a trip
  pauseMin: 0.4,                  // pause length in seconds
  pauseMax: 1.6,

  wallMargin: 140,                // enemies start steering away from walls here
  separationPadding: 30,          // preferred extra gap between robots
  spawnMinDistanceFromPlayer: 300,
  spawnMinDistanceBetween: 160
};

/* Red / orange colour pairs: [main colour, accent colour] */
const ENEMY_PALETTES = [
  [0xff2d2d, 0xffa000],
  [0xff5a1f, 0xffc400],
  [0xff3b30, 0xff8c00],
  [0xff6a00, 0xff3030],
  [0xe8281e, 0xffb000]
];

/* =====================================================================
   ENEMY CLASS
   One instance = one AI robot. Each enemy has its own speed, target
   and timers, so every robot moves independently.
   ===================================================================== */
class Enemy {
  constructor(scene, id, x, y, palette) {
    this.scene = scene;
    this.id = id;

    // Personal traits
    this.speed = Phaser.Math.FloatBetween(ENEMY.minSpeed, ENEMY.maxSpeed);
    this.mainColor = palette[0];
    this.accentColor = palette[1];

    // Movement state
    this.velocity = new Phaser.Math.Vector2(0, 0);
    this.heading = Phaser.Math.FloatBetween(-Math.PI, Math.PI); // facing angle in radians

    // Wander state: "moving" toward a target, or "pausing"
    this.state = "moving";
    this.target = new Phaser.Math.Vector2(x, y);
    this.timer = 0;

    this.createVisuals(x, y);
    this.pickNewTarget();
    this.timer = Phaser.Math.FloatBetween(ENEMY.retargetMin, ENEMY.retargetMax);
  }

  /* Position helpers (so other code can treat an enemy like a point) */
  get x() { return this.container.x; }
  get y() { return this.container.y; }

  /* ---------- Visuals ---------- */
  createVisuals(x, y) {
    this.container = this.scene.add.container(x, y).setDepth(9);

    // Soft ground shadow
    const shadow = this.scene.add.ellipse(4, 8, 62, 52, 0x000000, 0.35);

    // Pulsing red aura (does not rotate)
    const aura = this.scene.add.circle(0, 0, 38, this.mainColor, 0.1);
    aura.setStrokeStyle(2, this.mainColor, 0.45);
    this.scene.tweens.add({
      targets: aura,
      alpha: { from: 0.5, to: 1 },
      scale: { from: 0.92, to: 1.08 },
      duration: Phaser.Math.Between(700, 1100),
      delay: Phaser.Math.Between(0, 600), // so enemies don't pulse in sync
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut"
    });

    // The robot body (drawn facing RIGHT, then rotated)
    this.body = this.scene.add.graphics();
    this.drawBody(this.body);

    // Small number label so each enemy is easy to identify (does not rotate)
    const label = this.scene.add.text(0, -48, "E" + this.id, {
      fontFamily: "Consolas, monospace",
      fontSize: "13px",
      color: "#ffb39a"
    }).setOrigin(0.5).setAlpha(0.85).setResolution(2);

    this.container.add([shadow, aura, this.body, label]);
  }

  /** Draws an angular red/orange robot, facing +X (right). */
  drawBody(g) {
    const main = this.mainColor;
    const accent = this.accentColor;

    // Angled side wings
    g.fillStyle(COLORS.enemyDark, 1);
    g.lineStyle(2, main, 0.95);
    const wingTop = [
      { x: -20, y: -12 }, { x: 2, y: -28 }, { x: 16, y: -23 }, { x: 4, y: -12 }
    ];
    const wingBottom = [
      { x: -20, y: 12 }, { x: 2, y: 28 }, { x: 16, y: 23 }, { x: 4, y: 12 }
    ];
    g.fillPoints(wingTop, true);
    g.strokePoints(wingTop, true);
    g.fillPoints(wingBottom, true);
    g.strokePoints(wingBottom, true);

    // Main angular (octagon-like) body
    const bodyShape = [
      { x: -22, y: -12 }, { x: -12, y: -20 }, { x: 14, y: -20 }, { x: 24, y: -8 },
      { x: 24, y: 8 }, { x: 14, y: 20 }, { x: -12, y: 20 }, { x: -22, y: 12 }
    ];
    g.fillStyle(COLORS.enemyDark, 1);
    g.lineStyle(3, main, 1);
    g.fillPoints(bodyShape, true);
    g.strokePoints(bodyShape, true);

    // Panel lines
    g.lineStyle(1, accent, 0.5);
    g.lineBetween(-14, -12, -14, 12);
    g.lineBetween(-8, -15, -8, 15);

    // Glowing diamond core
    const core = [
      { x: -2, y: 0 }, { x: 5, y: -8 }, { x: 12, y: 0 }, { x: 5, y: 8 }
    ];
    g.fillStyle(accent, 0.3);
    g.fillCircle(5, 0, 12);
    g.fillStyle(accent, 1);
    g.fillPoints(core, true);

    // Angry slanted visor slits (front of the robot)
    g.fillStyle(0xffd04a, 1);
    g.fillPoints([{ x: 14, y: -12 }, { x: 23, y: -6 }, { x: 23, y: -2 }, { x: 14, y: -6 }], true);
    g.fillPoints([{ x: 14, y: 12 }, { x: 23, y: 6 }, { x: 23, y: 2 }, { x: 14, y: 6 }], true);

    // Forward cannon (visual only - enemies do not shoot yet)
    g.fillStyle(COLORS.enemyDark, 1);
    g.lineStyle(2, accent, 1);
    g.fillRect(22, -3, 15, 6);
    g.strokeRect(22, -3, 15, 6);
    g.fillStyle(accent, 1);
    g.fillRect(34, -3, 4, 6);
  }

  /* ---------- Wander behaviour ---------- */

  /** Chooses a new random point to walk to, somewhere inside the arena. */
  pickNewTarget() {
    const margin = ENEMY.radius + 60;

    for (let attempt = 0; attempt < 8; attempt++) {
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.FloatBetween(ENEMY.minWanderDistance, ENEMY.maxWanderDistance);
      const tx = Phaser.Math.Clamp(this.x + Math.cos(angle) * dist, margin, ARENA.width - margin);
      const ty = Phaser.Math.Clamp(this.y + Math.sin(angle) * dist, margin, ARENA.height - margin);

      // Accept the point only if it is still a worthwhile trip after clamping
      if (Phaser.Math.Distance.Between(this.x, this.y, tx, ty) > 150) {
        this.target.set(tx, ty);
        return;
      }
    }

    // Fallback: any random point in the arena
    this.target.set(
      Phaser.Math.FloatBetween(margin, ARENA.width - margin),
      Phaser.Math.FloatBetween(margin, ARENA.height - margin)
    );
  }

  /** Decides what to do after finishing (or abandoning) a trip. */
  finishTrip() {
    if (Math.random() < ENEMY.pauseChance) {
      this.state = "pausing";
      this.timer = Phaser.Math.FloatBetween(ENEMY.pauseMin, ENEMY.pauseMax);
    } else {
      this.state = "moving";
      this.pickNewTarget();
      this.timer = Phaser.Math.FloatBetween(ENEMY.retargetMin, ENEMY.retargetMax);
    }
  }

  /* ---------- Per-frame update ---------- */

  /**
   * @param {number} dt      seconds since last frame
   * @param {Array}  others  everything this enemy should keep its distance from
   *                         (other enemies and the player); each has .x and .y
   */
  update(dt, others) {
    this.updateWanderState(dt);

    // 1. Desired velocity from the wander behaviour
    const desired = new Phaser.Math.Vector2(0, 0);

    if (this.state === "moving") {
      const dx = this.target.x - this.x;
      const dy = this.target.y - this.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > 0.001) {
        // Slow down a little when close to the target (smooth arrival)
        const arrival = Phaser.Math.Clamp(dist / 150, 0.35, 1);
        desired.set((dx / dist) * this.speed * arrival, (dy / dist) * this.speed * arrival);
      }
    }

    // 2. Steering: stay away from walls and from other robots
    desired.add(this.getWallAvoidance());
    desired.add(this.getSeparation(others));

    // Don't allow crazy-fast speeds when several forces add up
    const maxDesired = this.speed * 1.6;
    if (desired.length() > maxDesired) {
      desired.setLength(maxDesired);
    }

    // 3. Smoothly blend toward the desired velocity (frame-rate independent)
    const blend = 1 - Math.exp(-ENEMY.responsiveness * dt);
    this.velocity.x += (desired.x - this.velocity.x) * blend;
    this.velocity.y += (desired.y - this.velocity.y) * blend;

    // 4. Move and keep inside the arena
    this.container.x += this.velocity.x * dt;
    this.container.y += this.velocity.y * dt;
    this.clampToArena();

    // 5. Smoothly rotate toward the movement direction
    if (this.velocity.length() > 20) {
      const targetAngle = Math.atan2(this.velocity.y, this.velocity.x);
      this.heading = Phaser.Math.Angle.RotateTo(this.heading, targetAngle, ENEMY.turnSpeed * dt);
      this.heading = Phaser.Math.Angle.Wrap(this.heading);
      this.body.setRotation(this.heading);
    }
  }

  /** Handles timers and switching between "moving" and "pausing". */
  updateWanderState(dt) {
    this.timer -= dt;

    if (this.state === "moving") {
      const dist = Phaser.Math.Distance.Between(this.x, this.y, this.target.x, this.target.y);
      if (dist < 40 || this.timer <= 0) {
        this.finishTrip();
      }
    } else if (this.timer <= 0) {
      // Pause is over: pick a new destination
      this.state = "moving";
      this.pickNewTarget();
      this.timer = Phaser.Math.FloatBetween(ENEMY.retargetMin, ENEMY.retargetMax);
    }
  }

  /** A push away from any wall the enemy is getting close to. */
  getWallAvoidance() {
    const push = new Phaser.Math.Vector2(0, 0);
    const m = ENEMY.wallMargin;

    if (this.x < m) push.x += (m - this.x) / m;
    if (this.x > ARENA.width - m) push.x -= (this.x - (ARENA.width - m)) / m;
    if (this.y < m) push.y += (m - this.y) / m;
    if (this.y > ARENA.height - m) push.y -= (this.y - (ARENA.height - m)) / m;

    return push.scale(this.speed * 1.5);
  }

  /** A push away from other robots that are too close. */
  getSeparation(others) {
    const push = new Phaser.Math.Vector2(0, 0);
    const comfortDistance = ENEMY.radius * 2 + ENEMY.separationPadding;

    for (const other of others) {
      let dx = this.x - other.x;
      let dy = this.y - other.y;
      let dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < comfortDistance) {
        if (dist < 0.001) { dx = 1; dy = 0; dist = 1; } // exactly on top: pick any direction
        const strength = (comfortDistance - dist) / comfortDistance;
        push.x += (dx / dist) * strength;
        push.y += (dy / dist) * strength;
      }
    }

    return push.scale(this.speed * 2.5);
  }

  /** Hard limit: the robot can never leave the arena. */
  clampToArena() {
    const r = ENEMY.radius;
    const cx = Phaser.Math.Clamp(this.container.x, r, ARENA.width - r);
    const cy = Phaser.Math.Clamp(this.container.y, r, ARENA.height - r);

    if (cx !== this.container.x) this.velocity.x = 0;
    if (cy !== this.container.y) this.velocity.y = 0;

    this.container.setPosition(cx, cy);
  }
}

/* =====================================================================
   MAIN SCENE
   ===================================================================== */
class BlindzoneScene extends Phaser.Scene {
  constructor() {
    super({ key: "BlindzoneScene" });
  }

  /* ---------- Runs once when the scene starts ---------- */
  create() {
    this.createArena();
    this.createPlayer();
    this.createEnemies();
    this.createInput();
    this.createCamera();
  }

  /* ---------- Runs every frame (target: 60 FPS) ---------- */
  update(time, delta) {
    // Convert delta to seconds, capped so a lag spike can't teleport anything
    const dt = Math.min(delta / 1000, 0.05);

    // Player
    const moveDirection = this.getMoveDirection();
    this.movePlayer(moveDirection, dt);

    const aimAngle = this.getAimAngle();
    this.rotateBody(moveDirection, aimAngle, dt);
    this.rotateTurret(aimAngle);

    // Enemies
    this.updateEnemies(dt);
  }

  /* =====================================================================
     ARENA
     ===================================================================== */
  createArena() {
    const W = ARENA.width;
    const H = ARENA.height;
    const g = this.add.graphics().setDepth(0);

    // 1. Floor
    g.fillStyle(COLORS.floor, 1);
    g.fillRect(0, 0, W, H);

    // 2. Subtle grid
    for (let x = 0, i = 0; x <= W; x += ARENA.gridSize, i++) {
      const major = i % ARENA.majorEvery === 0;
      g.lineStyle(major ? 2 : 1, major ? COLORS.gridMajor : COLORS.gridMinor, major ? 0.55 : 0.4);
      g.lineBetween(x, 0, x, H);
    }
    for (let y = 0, j = 0; y <= H; y += ARENA.gridSize, j++) {
      const major = j % ARENA.majorEvery === 0;
      g.lineStyle(major ? 2 : 1, major ? COLORS.gridMajor : COLORS.gridMinor, major ? 0.55 : 0.4);
      g.lineBetween(0, y, W, y);
    }

    // 3. Decorative center ring
    g.lineStyle(2, COLORS.cyan, 0.25);
    g.strokeCircle(W / 2, H / 2, 180);
    g.lineStyle(1, COLORS.cyan, 0.18);
    g.strokeCircle(W / 2, H / 2, 260);
    g.fillStyle(COLORS.cyan, 0.35);
    g.fillCircle(W / 2, H / 2, 6);

    // 4. Glowing cyan boundary (several strokes, wide and faint to thin and bright)
    const glowLayers = [
      { width: 28, alpha: 0.03 },
      { width: 18, alpha: 0.05 },
      { width: 10, alpha: 0.09 },
      { width: 5,  alpha: 0.22 },
      { width: 2,  alpha: 1.0 }
    ];
    glowLayers.forEach((layer) => {
      g.lineStyle(layer.width, COLORS.cyan, layer.alpha);
      g.strokeRect(0, 0, W, H);
    });

    // 5. Bright corner brackets
    const len = 70;
    g.lineStyle(4, COLORS.white, 0.95);
    g.beginPath();
    // top-left
    g.moveTo(0, len);  g.lineTo(0, 0);  g.lineTo(len, 0);
    // top-right
    g.moveTo(W - len, 0);  g.lineTo(W, 0);  g.lineTo(W, len);
    // bottom-right
    g.moveTo(W, H - len);  g.lineTo(W, H);  g.lineTo(W - len, H);
    // bottom-left
    g.moveTo(len, H);  g.lineTo(0, H);  g.lineTo(0, H - len);
    g.strokePath();
  }

  /* =====================================================================
     PLAYER
     ===================================================================== */
  createPlayer() {
    // Start in the middle of the arena
    this.player = this.add.container(ARENA.width / 2, ARENA.height / 2).setDepth(10);

    // Soft ground shadow
    const shadow = this.add.ellipse(4, 8, 62, 52, 0x000000, 0.35);

    // Pulsing cyan aura (does not rotate)
    this.aura = this.add.circle(0, 0, 38, COLORS.cyan, 0.12);
    this.aura.setStrokeStyle(2, COLORS.cyan, 0.45);
    this.tweens.add({
      targets: this.aura,
      alpha: { from: 0.5, to: 1 },
      scale: { from: 0.92, to: 1.08 },
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut"
    });

    // The robot body (drawn facing RIGHT, then rotated toward its movement)
    this.robot = this.add.graphics();
    this.drawRobot(this.robot);

    // The gun turret (drawn pointing RIGHT, rotated toward the mouse)
    this.turret = this.add.graphics();
    this.drawTurret(this.turret);

    // Order matters: later items are drawn on top
    this.player.add([shadow, this.aura, this.robot, this.turret]);

    // Movement / facing state
    this.velocity = new Phaser.Math.Vector2(0, 0);
    this.bodyAngle = 0; // current angle of the robot body (radians)
    this.aimAngle = 0;  // current angle of the gun (radians)
  }

  /** Draws the robot body using geometric shapes. Faces +X (right). */
  drawRobot(g) {
    // Side thruster pods
    g.fillStyle(COLORS.robotDark, 1);
    g.lineStyle(2, COLORS.cyan, 0.9);
    g.fillRoundedRect(-16, -25, 30, 10, 4);
    g.strokeRoundedRect(-16, -25, 30, 10, 4);
    g.fillRoundedRect(-16, 15, 30, 10, 4);
    g.strokeRoundedRect(-16, 15, 30, 10, 4);

    // Main body
    g.fillStyle(COLORS.robotBody, 1);
    g.lineStyle(3, COLORS.cyan, 1);
    g.fillRoundedRect(-20, -17, 40, 34, 9);
    g.strokeRoundedRect(-20, -17, 40, 34, 9);

    // Body panel lines
    g.lineStyle(1, COLORS.cyanSoft, 0.5);
    g.lineBetween(-12, -10, -12, 10);
    g.lineBetween(-6, -12, -6, 12);

    // Head / visor (front of the body, shows which way it is moving)
    g.fillStyle(COLORS.robotDark, 1);
    g.lineStyle(2, COLORS.cyanSoft, 1);
    g.fillRoundedRect(8, -11, 15, 22, 6);
    g.strokeRoundedRect(8, -11, 15, 22, 6);
    g.fillStyle(COLORS.cyan, 1);
    g.fillRoundedRect(14, -7, 6, 14, 3);
  }

  /** Draws the gun turret: round base, barrel, glowing muzzle and a faint aim line. */
  drawTurret(g) {
    // Faint aim guide line extending from the muzzle
    g.lineStyle(1, COLORS.cyan, 0.3);
    g.lineBetween(44, 0, 130, 0);

    // Barrel
    g.fillStyle(COLORS.robotDark, 1);
    g.lineStyle(2, COLORS.cyanSoft, 1);
    g.fillRoundedRect(6, -4, 30, 8, 2);
    g.strokeRoundedRect(6, -4, 30, 8, 2);

    // Glowing muzzle tip
    g.fillStyle(COLORS.cyan, 1);
    g.fillRect(32, -3, 6, 6);
    g.fillStyle(COLORS.white, 1);
    g.fillTriangle(40, -4, 47, 0, 40, 4);

    // Round turret base (drawn last so it covers the barrel's back end)
    g.fillStyle(COLORS.robotBody, 1);
    g.lineStyle(3, COLORS.cyan, 1);
    g.fillCircle(0, 0, 12);
    g.strokeCircle(0, 0, 12);

    // Glowing core in the middle of the turret
    g.fillStyle(COLORS.cyan, 0.3);
    g.fillCircle(0, 0, 8);
    g.fillStyle(COLORS.cyan, 1);
    g.fillCircle(0, 0, 4);
  }

  /* =====================================================================
     ENEMIES
     ===================================================================== */
  createEnemies() {
    this.enemies = [];

    const margin = ENEMY.radius + 80;
    const spawned = []; // positions already used

    for (let i = 0; i < ENEMY.count; i++) {
      let pos = null;

      // Try random positions that are far from the player and from other enemies
      for (let attempt = 0; attempt < 100 && !pos; attempt++) {
        const x = Phaser.Math.FloatBetween(margin, ARENA.width - margin);
        const y = Phaser.Math.FloatBetween(margin, ARENA.height - margin);

        const farFromPlayer =
          Phaser.Math.Distance.Between(x, y, this.player.x, this.player.y) >=
          ENEMY.spawnMinDistanceFromPlayer;
        const farFromOthers = spawned.every(
          (p) => Phaser.Math.Distance.Between(x, y, p.x, p.y) >= ENEMY.spawnMinDistanceBetween
        );

        if (farFromPlayer && farFromOthers) {
          pos = { x, y };
        }
      }

      // Fallback (very unlikely): place on a ring around the arena center
      if (!pos) {
        const angle = (i / ENEMY.count) * Math.PI * 2;
        pos = {
          x: ARENA.width / 2 + Math.cos(angle) * 500,
          y: ARENA.height / 2 + Math.sin(angle) * 500
        };
      }

      spawned.push(pos);
      const palette = ENEMY_PALETTES[i % ENEMY_PALETTES.length];
      this.enemies.push(new Enemy(this, i + 1, pos.x, pos.y, palette));
    }
  }

  updateEnemies(dt) {
    // Let every enemy think and move on its own
    for (const enemy of this.enemies) {
      const others = this.enemies.filter((e) => e !== enemy);
      others.push(this.player); // enemies also keep their distance from the player
      enemy.update(dt, others);
    }

    // Final safety step: push apart anything that still overlaps
    this.resolveOverlaps();
  }

  /** Separates overlapping robots. Only enemies are moved, never the player. */
  resolveOverlaps() {
    const enemyGap = ENEMY.radius * 2;

    // Enemy vs enemy: each moves half the overlap
    for (let i = 0; i < this.enemies.length; i++) {
      for (let j = i + 1; j < this.enemies.length; j++) {
        const a = this.enemies[i];
        const b = this.enemies[j];

        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < enemyGap) {
          if (dist < 0.001) { dx = 1; dy = 0; dist = 1; }
          const nx = dx / dist;
          const ny = dy / dist;
          const half = (enemyGap - dist) / 2;

          a.container.setPosition(a.x - nx * half, a.y - ny * half);
          b.container.setPosition(b.x + nx * half, b.y + ny * half);
        }
      }
    }

    // Enemy vs player: the enemy moves the whole overlap away from the player
    const playerGap = ENEMY.radius + PLAYER.radius;
    for (const enemy of this.enemies) {
      let dx = enemy.x - this.player.x;
      let dy = enemy.y - this.player.y;
      let dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < playerGap) {
        if (dist < 0.001) { dx = 1; dy = 0; dist = 1; }
        const overlap = playerGap - dist;
        enemy.container.setPosition(
          enemy.x + (dx / dist) * overlap,
          enemy.y + (dy / dist) * overlap
        );
      }
    }

    // Pushing may have nudged someone into a wall, so clamp everyone again
    for (const enemy of this.enemies) {
      enemy.clampToArena();
    }
  }

  /* =====================================================================
     INPUT (keyboard for movement, mouse for aiming)
     ===================================================================== */
  createInput() {
    // Keyboard: arrow keys + WASD
    this.cursors = this.input.keyboard.createCursorKeys();
    this.wasd = this.input.keyboard.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D
    });

    // Mouse: remember the pointer's world position
    this.pointerWorld = new Phaser.Math.Vector2(0, 0);
    this.pointerReady = false; // becomes true after the first mouse movement or click

    // Ignore the pointer until the player has actually used it,
    // otherwise the gun would snap toward the top-left corner at start.
    this.input.on("pointermove", () => { this.pointerReady = true; });
    this.input.on("pointerdown", () => { this.pointerReady = true; });

    this.input.setDefaultCursor("crosshair");
  }

  /** Returns a direction vector from the keys. Diagonals are normalized to length 1. */
  getMoveDirection() {
    const left = this.cursors.left.isDown || this.wasd.left.isDown;
    const right = this.cursors.right.isDown || this.wasd.right.isDown;
    const up = this.cursors.up.isDown || this.wasd.up.isDown;
    const down = this.cursors.down.isDown || this.wasd.down.isDown;

    const dir = new Phaser.Math.Vector2(
      (right ? 1 : 0) - (left ? 1 : 0),
      (down ? 1 : 0) - (up ? 1 : 0)
    );

    // Without this, moving diagonally would be about 41% faster
    if (dir.lengthSq() > 0) {
      dir.normalize();
    }
    return dir;
  }

  /** Returns the angle (radians) from the robot to the mouse pointer, or null if unavailable. */
  getAimAngle() {
    if (!this.pointerReady) {
      return null;
    }

    // Convert the pointer's screen position to world coordinates.
    // (Done every frame, so aiming stays correct while the camera moves.)
    const pointer = this.input.activePointer;
    this.cameras.main.getWorldPoint(pointer.x, pointer.y, this.pointerWorld);

    const dx = this.pointerWorld.x - this.player.x;
    const dy = this.pointerWorld.y - this.player.y;

    // If the pointer is exactly on top of the robot, keep the previous aim
    if (dx * dx + dy * dy < 16) {
      return null;
    }
    return Math.atan2(dy, dx);
  }

  /* =====================================================================
     PLAYER MOVEMENT
     ===================================================================== */
  movePlayer(direction, dt) {
    // Smoothly blend current velocity toward the desired velocity
    // (frame-rate independent, so it feels the same at any FPS)
    const blend = 1 - Math.exp(-PLAYER.responsiveness * dt);
    this.velocity.x += (direction.x * PLAYER.maxSpeed - this.velocity.x) * blend;
    this.velocity.y += (direction.y * PLAYER.maxSpeed - this.velocity.y) * blend;

    // Stop tiny leftover drifting
    if (direction.lengthSq() === 0 && this.velocity.lengthSq() < 4) {
      this.velocity.set(0, 0);
    }

    // Apply velocity
    let x = this.player.x + this.velocity.x * dt;
    let y = this.player.y + this.velocity.y * dt;

    // Keep the player inside the arena walls
    const minX = PLAYER.radius;
    const maxX = ARENA.width - PLAYER.radius;
    const minY = PLAYER.radius;
    const maxY = ARENA.height - PLAYER.radius;

    if (x < minX) { x = minX; this.velocity.x = 0; }
    if (x > maxX) { x = maxX; this.velocity.x = 0; }
    if (y < minY) { y = minY; this.velocity.y = 0; }
    if (y > maxY) { y = maxY; this.velocity.y = 0; }

    this.player.setPosition(x, y);
  }

  /* =====================================================================
     PLAYER ROTATION
     ===================================================================== */

  /** Turns the robot body smoothly (toward movement, or toward the mouse). */
  rotateBody(moveDirection, aimAngle, dt) {
    let targetAngle = null;

    if (CONTROL.bodyFacesAim) {
      targetAngle = aimAngle;
    } else if (moveDirection.lengthSq() > 0) {
      targetAngle = moveDirection.angle();
    }

    // If there is no target, the body keeps its last facing direction
    if (targetAngle !== null) {
      this.bodyAngle = Phaser.Math.Angle.RotateTo(
        this.bodyAngle,
        targetAngle,
        PLAYER.bodyTurnSpeed * dt
      );
      this.robot.setRotation(this.bodyAngle);
    }
  }

  /** Points the gun at the mouse pointer instantly (responsive aiming). */
  rotateTurret(aimAngle) {
    if (aimAngle !== null) {
      this.aimAngle = aimAngle;
      this.turret.setRotation(this.aimAngle);
    }
  }

  /* =====================================================================
     CAMERA
     ===================================================================== */
  createCamera() {
    const cam = this.cameras.main;
    const pad = 250; // extra space around the arena so the glowing edge is visible

    cam.setBackgroundColor(COLORS.background);
    cam.setBounds(-pad, -pad, ARENA.width + pad * 2, ARENA.height + pad * 2);
    cam.startFollow(this.player, true, 0.08, 0.08); // smooth follow
    cam.roundPixels = true;

    // Adjust zoom now and whenever the browser window is resized
    this.updateCameraZoom();
    this.scale.on("resize", this.updateCameraZoom, this);
  }

  /** Scales the view so the game looks good on small and large windows. */
  updateCameraZoom() {
    const w = this.scale.width;
    const h = this.scale.height;
    const zoom = Phaser.Math.Clamp(Math.min(w / 1280, h / 720), 0.6, 1.6);
    this.cameras.main.setZoom(zoom);
  }
}

/* =====================================================================
   GAME CONFIG
   ===================================================================== */
const config = {
  type: Phaser.AUTO,
  parent: "game-container",
  width: window.innerWidth,
  height: window.innerHeight,
  backgroundColor: "#03060d",
  scale: {
    mode: Phaser.Scale.RESIZE,           // canvas always fills the window
    autoCenter: Phaser.Scale.NO_CENTER
  },
  fps: {
    target: 60
  },
  render: {
    antialias: true
  },
  scene: [BlindzoneScene]
};

const game = new Phaser.Game(config);