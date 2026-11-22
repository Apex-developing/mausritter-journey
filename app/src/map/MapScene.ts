import {
  Application,
  Assets,
  BlurFilter,
  ColorMatrixFilter,
  Container,
  Filter,
  GlProgram,
  Graphics,
  Particle,
  ParticleContainer,
  Rectangle,
  Sprite,
  Text,
  Texture,
  defaultFilterVert,
  type ColorMatrix,
  type FederatedPointerEvent,
} from 'pixi.js';
import { corners, toPixel, type NumberedHex } from '../core/hex';
import { FOG_FRAGMENT } from './fogShader';

/**
 * Сцена мапи (SPEC 8.2): тло → гекси → туман → фішки → погода → освітлення.
 * React передає стан; анімації, панорама й масштаб живуть тут, у тікері PixiJS.
 */

export type HexType = 'countryside' | 'forest' | 'river' | 'hills' | 'mountains' | 'swamp';
export type Weather = 'clear' | 'rain' | 'storm' | 'snow';
/** Варти доби: 0 — ранок, 1 — день, 2 — вечір, 3 — ніч (Правила, с. 20). */
export type Watch = 0 | 1 | 2 | 3;
export type HexVisibility = 'hidden' | 'known' | 'revealed';
export type HexMarker = 'home' | 'settlement' | 'mainSite' | 'sideSite' | 'safe';
export type SceneZone = 'home' | 'outskirts' | 'borderland' | 'wilds';

export interface SceneHex extends NumberedHex {
  type: HexType;
  state: HexVisibility;
  zone: SceneZone;
  marker?: HexMarker;
  /** PNG лицьової сторони й сорочки з маніфесту (SPEC 9); немає — малюємо заглушку. */
  faceUrl?: string | null;
  backUrl?: string | null;
  /** PNG позначки поселення, локації чи укриття (SPEC 9); немає — малюємо кодом. */
  markerUrl?: string | null;
}

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
/** auto — знижуємо самі, якщо кадрів менше ~45 за секунду (SPEC 8.4). */
export type Quality = 'auto' | 'high' | 'low';

export interface SceneCallbacks {
  onHexTap?: (n: number) => void;
  onHexHold?: (n: number) => void;
}

const HEX_SIZE = 64;
/** Сутінковий синьо-сірий туман: на нічному тлі мапи не світиться, а приглушує. */
const FOG_COLOR = 0x4f5a76;
const FLIP_MS = 600;
const HOLD_MS = 450;
const MOVE_PX = 8;

const FRONT_COLORS: Record<HexType, number> = {
  countryside: 0x9fb35a,
  forest: 0x3f6b4a,
  river: 0x4f86a8,
  hills: 0xb59a5c,
  mountains: 0x8d8a86,
  swamp: 0x5d7051,
};

/** Сорочки темнішають з відстанню від дому — гравці бачать, де небезпечніше (SPEC 6.5). */
const BACK_COLORS: Record<SceneZone, number> = {
  home: 0x2f3f66,
  outskirts: 0x2b3a5e,
  borderland: 0x232f4d,
  wilds: 0x171f36,
};

const I = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
const WATCH_MATRIX: Record<Watch, number[]> = {
  0: [1.05, 0.05, 0, 0, 0.03, 0, 0.97, 0.03, 0, 0.01, 0, 0, 0.92, 0, 0.05, 0, 0, 0, 1, 0],
  1: I,
  2: [1.1, 0.1, 0, 0, 0.04, 0.02, 0.9, 0, 0, 0, 0, 0, 0.68, 0, 0, 0, 0, 0, 1, 0],
  3: [0.32, 0.12, 0.08, 0, 0, 0.1, 0.38, 0.14, 0, 0.01, 0.14, 0.2, 0.62, 0, 0.07, 0, 0, 0, 1, 0],
};
const WATCH_VIGNETTE: Record<Watch, number> = { 0: 0.35, 1: 0.2, 2: 0.5, 3: 0.9 };

/** Насиченість: s > 1 яскравіше, s < 1 блідіше (ваги яскравості — стандартні 0.3086/0.6094/0.082). */
function saturation(sat: number, offset: [number, number, number] = [0, 0, 0], gain: [number, number, number] = [1, 1, 1]): number[] {
  const [lr, lg, lb] = [0.3086, 0.6094, 0.082].map((l) => (1 - sat) * l);
  return [
    (lr + sat) * gain[0], lg * gain[0], lb * gain[0], 0, offset[0],
    lr * gain[1], (lg + sat) * gain[1], lb * gain[1], 0, offset[1],
    lr * gain[2], lg * gain[2], (lb + sat) * gain[2], 0, offset[2],
    0, 0, 0, 1, 0,
  ];
}

/** Сезонна корекція шару гексів (SPEC 8.3): весна свіжіша, літо насиченіше, осінь тепліша, зима холодна й світла. */
const SEASON_MATRIX: Record<Season, number[]> = {
  spring: saturation(1.08, [0, 0.03, 0.01], [1, 1.04, 1]),
  summer: saturation(1.25, [0.02, 0.01, 0], [1.03, 1.02, 0.96]),
  autumn: saturation(0.95, [0.03, 0.01, 0], [1.06, 0.98, 0.86]),
  winter: saturation(0.55, [0.06, 0.08, 0.14], [1, 1.02, 1.08]),
};

interface HexView {
  data: SceneHex;
  node: Container;
  back: Container;
  known: Container;
  front: Container;
  fog: Graphics;
}

interface Tween {
  t: number;
  ms: number;
  step: (p: number) => void;
  done?: () => void;
}

export class MapScene {
  private app!: Application;
  private root = new Container();
  private world = new Container();
  private hexLayer = new Container();
  private fogLayer = new Container();
  private tokenLayer = new Container();
  private fxLayer = new Container();
  private weatherLayer!: ParticleContainer;
  private flash = new Graphics();
  private vignette!: Sprite;
  private torch!: Sprite;
  private party = new Container();
  private lighting = new ColorMatrixFilter();
  private fogFilter!: Filter;
  private fogBlur = new BlurFilter({ strength: 10, quality: 3 });
  private seasonFilter = new ColorMatrixFilter();
  private ambientLayer!: ParticleContainer;
  private season: Season = 'spring';
  private quality: Quality = 'auto';
  /** 0 — усе, 1 — менше частинок, без сезонних; 2 — ще й туман без шейдера. */
  private level = 0;
  private fpsWindow = { frames: 0, ms: 0 };

  private hexes = new Map<number, HexView>();
  private tweens: Tween[] = [];
  private matrixFrom = I;
  private matrixTo = I;
  private matrixT = 1;
  private vignetteTo = 0.2;
  private weather: Weather = 'clear';
  private watch: Watch = 1;
  private partyHex = 1;
  private gmView = false;
  private reducedMotion = false;
  private destroyed = false;
  private resizeObs?: ResizeObserver;
  private cb: SceneCallbacks;

  // Панорама й масштаб
  private fitScale = 1;
  private userScale = 1;
  private pan = { x: 0, y: 0 };
  private pointers = new Map<number, { x: number; y: number }>();
  private gesture: { dist: number; scale: number; cx: number; cy: number; panX: number; panY: number } | null = null;
  private panned = false;
  private cleanupDom: (() => void) | null = null;

  constructor(cb: SceneCallbacks = {}) {
    this.cb = cb;
  }

  async init(host: HTMLElement, opts: { reducedMotion?: boolean } = {}) {
    this.reducedMotion = !!opts.reducedMotion;
    this.app = new Application();
    await this.app.init({
      resizeTo: host,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      preference: 'webgl',
    });
    if (this.destroyed) {
      this.app.destroy(true);
      return;
    }
    const canvas = this.app.canvas;
    canvas.classList.add('gesture-surface');
    host.appendChild(canvas);

    this.fogFilter = new Filter({
      glProgram: GlProgram.from({ vertex: defaultFilterVert, fragment: FOG_FRAGMENT, name: 'mr-fog' }),
      resources: { fogUniforms: { uTime: { value: 0, type: 'f32' } } },
      padding: 40,
    });
    this.fogLayer.filters = [this.fogBlur, this.fogFilter];
    this.hexLayer.filters = [this.seasonFilter];

    this.world.addChild(this.hexLayer, this.tokenLayer, this.fogLayer, this.fxLayer);
    this.weatherLayer = new ParticleContainer({
      texture: this.makeRainTexture(),
      dynamicProperties: { position: true, rotation: false, color: false, vertex: false },
    });
    this.vignette = new Sprite(
      this.makeRadialTexture(512, [
        [0, 'rgba(0,0,0,0)'],
        [0.55, 'rgba(0,0,0,0)'],
        [1, 'rgba(5,8,20,1)'],
      ]),
    );
    this.vignette.eventMode = 'none';
    this.torch = new Sprite(
      this.makeRadialTexture(256, [
        [0, 'rgba(255,190,90,0.85)'],
        [0.4, 'rgba(255,150,50,0.35)'],
        [1, 'rgba(255,120,30,0)'],
      ]),
    );
    this.torch.anchor.set(0.5);
    this.torch.blendMode = 'add';
    this.torch.alpha = 0;
    this.tokenLayer.addChild(this.torch, this.party);
    this.tokenLayer.eventMode = 'none';
    this.fogLayer.eventMode = 'none';
    this.buildParty();

    this.ambientLayer = new ParticleContainer({
      dynamicProperties: { position: true, rotation: true, color: true, vertex: false },
    });
    this.root.addChild(this.world, this.ambientLayer, this.weatherLayer, this.flash);
    this.root.filters = [this.lighting];
    this.app.stage.addChild(this.root, this.vignette);

    this.app.ticker.add((t) => this.tick(t.deltaMS));
    this.resizeObs = new ResizeObserver(() => this.layout());
    this.resizeObs.observe(host);
    this.attachPanZoom(canvas);
    this.layout();
    // Застосувати те, що React встиг передати до готовності сцени.
    this.setWatch(this.watch, true);
    this.setWeather(this.weather);
    this.setSeason(this.season);
    if (import.meta.env.DEV) (window as unknown as { __mrScene: MapScene }).__mrScene = this;
  }

  destroy() {
    this.destroyed = true;
    this.resizeObs?.disconnect();
    this.cleanupDom?.();
    if (this.app?.renderer) this.app.destroy(true, { children: true, texture: true });
  }

  // ── Публічне API ───────────────────────────────────────────

  setHexes(hexes: SceneHex[]) {
    this.hexLayer.removeChildren();
    this.fogLayer.removeChildren();
    this.hexes.clear();
    for (const h of hexes) this.addHex(h);
    this.placeParty(this.partyHex, false);
    this.userScale = 1;
    this.pan = { x: 0, y: 0 };
    this.layout();
  }

  /** Змінити стан гекса; відкриття анімується переворотом. */
  setHexState(n: number, state: HexVisibility, animate = true) {
    const v = this.hexes.get(n);
    if (!v || v.data.state === state) return;
    const wasRevealed = v.data.state === 'revealed';
    v.data.state = state;
    if (state === 'revealed' && !wasRevealed && animate && !this.reducedMotion && !this.gmView) {
      this.flip(v);
      return;
    }
    this.applyVisual(v);
  }

  setGmView(on: boolean) {
    this.gmView = on;
    for (const v of this.hexes.values()) this.applyVisual(v);
  }

  setSeason(season: Season) {
    this.season = season;
    this.seasonFilter.matrix = SEASON_MATRIX[season] as ColorMatrix;
    if (this.ambientLayer) this.spawnAmbient();
  }

  setMotion(reduced: boolean) {
    this.reducedMotion = reduced;
    if (!this.app?.renderer) return;
    this.setWeather(this.weather);
    this.spawnAmbient();
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.applyLevel(q === 'low' ? 2 : 0);
  }

  movePartyTo(n: number, animate = true) {
    this.placeParty(n, animate && !this.reducedMotion);
  }

  /** Повернути масштаб і центр до «вся мапа на екрані». */
  fitView() {
    this.userScale = 1;
    this.pan = { x: 0, y: 0 };
    this.layout();
  }

  setWatch(w: Watch, instant = false) {
    this.watch = w;
    // До завершення init() лише запам'ятовуємо — застосуємо, коли сцена буде готова.
    if (!this.vignette) return;
    this.matrixFrom = this.currentMatrix();
    this.matrixTo = WATCH_MATRIX[w];
    this.matrixT = instant || this.reducedMotion ? 1 : 0;
    this.vignetteTo = WATCH_VIGNETTE[w];
    if (instant) this.vignette.alpha = this.vignetteTo;
  }

  setWeather(w: Weather) {
    this.weather = w;
    if (!this.weatherLayer) return;
    this.weatherLayer.particleChildren.length = 0;
    if (w === 'clear' || this.reducedMotion) {
      this.weatherLayer.update();
      return;
    }
    const { width, height } = this.app.screen;
    const full = w === 'storm' ? 1000 : w === 'rain' ? 600 : 350;
    const count = this.level === 0 ? full : Math.round(full / 3);
    this.weatherLayer.texture = w === 'snow' ? this.makeSnowTexture() : this.makeRainTexture();
    for (let i = 0; i < count; i++) {
      this.weatherLayer.addParticle(
        new Particle({
          texture: this.weatherLayer.texture,
          x: Math.random() * width,
          y: Math.random() * height,
          rotation: w === 'snow' ? 0 : w === 'storm' ? 0.35 : 0.2,
          alpha: 0.35 + Math.random() * 0.45,
          scaleX: w === 'snow' ? 0.5 + Math.random() : 1,
          scaleY: w === 'snow' ? 0.5 + Math.random() : 0.7 + Math.random() * 0.6,
        }),
      );
    }
    this.weatherLayer.update();
  }

  /** Середня вартість кадру в мс — для перевірки на пристроях. */
  benchmark(frames = 60): number {
    const gl = (this.app.renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) {
      this.tick(16.67);
      this.app.render();
    }
    gl?.finish();
    return (performance.now() - t0) / frames;
  }

  // ── Побудова гекса ─────────────────────────────────────────

  private addHex(h: SceneHex) {
    const pts = corners(HEX_SIZE).flatMap((c) => [c.x, c.y]);
    const inner = corners(HEX_SIZE - 6).flatMap((c) => [c.x, c.y]);
    const { x, y } = toPixel(h, HEX_SIZE);

    const node = new Container();
    node.position.set(x, y);
    node.eventMode = 'static';
    node.cursor = 'pointer';

    const back = new Container();
    back.addChild(
      new Graphics()
        .poly(pts)
        .fill({ color: BACK_COLORS[h.zone] })
        .stroke({ width: 2, color: 0x0f1626 })
        .poly(inner)
        .stroke({ width: 1.5, color: 0xe0a83a, alpha: 0.35 }),
    );

    // «Відомий» гекс: про нього чули, але ще не бачили (SPEC 6.7, чутки).
    const known = new Container();
    const q = new Text({ text: '?', style: { fontFamily: 'Kurale', fontSize: 40, fill: 0xe0a83a } });
    q.anchor.set(0.5);
    known.addChild(new Graphics().poly(inner).stroke({ width: 3, color: 0xe0a83a, alpha: 0.7 }), q);

    const front = new Container();
    const g = new Graphics().poly(pts).fill({ color: FRONT_COLORS[h.type] }).stroke({ width: 2, color: 0x3a2a1e });
    const glyph = new Graphics();
    drawGlyph(glyph, h.type);
    const marker = new Graphics();
    if (h.marker) drawMarker(marker, h.marker);
    const label = new Text({
      text: String(h.n),
      style: { fontFamily: 'Kurale', fontSize: 18, fill: 0xf2e6c9, stroke: { color: 0x3a2a1e, width: 3 } },
    });
    label.anchor.set(0.5);
    label.position.set(0, HEX_SIZE * 0.62);
    front.addChild(g, glyph, marker, label);
    // Ваші PNG підміняють заглушку, щойно завантажаться; маркер і номер лишаються поверх.
    if (h.faceUrl) this.attachTexture(front, h.faceUrl, 1, glyph);
    if (h.markerUrl) this.attachMarker(front, h.markerUrl, marker);
    if (h.backUrl) this.attachTexture(back, h.backUrl, 1);

    node.addChild(back, known, front);
    this.hexLayer.addChild(node);

    // Колір важливий лише без шейдера (економна якість): тоді туман — це сама розмита маска.
    const fog = new Graphics().poly(corners(HEX_SIZE * 1.08).flatMap((c) => [c.x, c.y])).fill({ color: FOG_COLOR });
    fog.position.set(x, y);
    this.fogLayer.addChild(fog);

    this.attachPress(node, h.n);
    const v: HexView = { data: { ...h }, node, back, known, front, fog };
    this.hexes.set(h.n, v);
    this.applyVisual(v);
  }

  /** Що видно зараз: залежить від стану гекса і від того, чи увімкнено перегляд Майстра. */
  private applyVisual(v: HexView) {
    const s = v.data.state;
    const showFront = s === 'revealed' || this.gmView;
    v.front.visible = showFront;
    v.front.alpha = s === 'revealed' ? 1 : 0.55;
    v.back.visible = !showFront;
    v.known.visible = !showFront && s === 'known';
    v.fog.visible = s !== 'revealed' && !this.gmView;
    v.fog.alpha = s === 'known' ? 0.45 : 1;
    v.node.scale.set(1);
  }

  private flip(v: HexView) {
    this.hexLayer.setChildIndex(v.node, this.hexLayer.children.length - 1);
    let swapped = false;
    const fogFrom = v.fog.alpha;
    this.animate(
      FLIP_MS,
      (p) => {
        const e = easeInOut(p);
        v.node.scale.x = Math.max(0.001, Math.abs(Math.cos(e * Math.PI)));
        v.node.scale.y = 1 + 0.1 * Math.sin(p * Math.PI);
        if (!swapped && e >= 0.5) {
          swapped = true;
          v.back.visible = false;
          v.known.visible = false;
          v.front.visible = true;
          v.front.alpha = 1;
          this.sparks(v.node.x, v.node.y);
        }
        v.fog.alpha = fogFrom * (1 - p);
      },
      () => this.applyVisual(v),
    );
  }

  private attachTexture(into: Container, url: string, index: number, hide?: Graphics) {
    void Assets.load<Texture>(url)
      .then((tex) => {
        if (this.destroyed) return;
        const sp = new Sprite(tex);
        sp.anchor.set(0.5);
        sp.width = HEX_SIZE * 2;
        sp.height = HEX_SIZE * Math.sqrt(3);
        into.addChildAt(sp, Math.min(index, into.children.length));
        if (hide) hide.visible = false;
      })
      .catch(() => {
        /* файл зник чи битий — лишаємо заглушку */
      });
  }

  /**
   * PNG-позначка у верхній частині гекса: вписуємо в квадрат ~1,1 сторони гекса,
   * зберігаючи пропорції, і ставимо під номером — номер лишається видно.
   */
  private attachMarker(front: Container, url: string, drawn: Graphics) {
    void Assets.load<Texture>(url)
      .then((tex) => {
        if (this.destroyed) return;
        const sp = new Sprite(tex);
        sp.anchor.set(0.5);
        const box = HEX_SIZE * 1.1;
        const k = Math.min(box / tex.width, box / tex.height);
        sp.scale.set(k);
        sp.position.set(0, -HEX_SIZE * 0.22);
        // Перед номером (останній дочірній елемент), але над тлом і значком місцевості.
        front.addChildAt(sp, Math.max(0, front.children.length - 1));
        drawn.visible = false;
      })
      .catch(() => {
        /* немає файлу — лишаємо позначку, намальовану кодом */
      });
  }

  /** Сезонні частинки (SPEC 8.3): пелюстки, світлячки, листя, сніжинки. */
  private spawnAmbient() {
    if (!this.ambientLayer || !this.app?.renderer) return;
    this.ambientLayer.particleChildren.length = 0;
    if (this.reducedMotion || this.level > 0) {
      this.ambientLayer.update();
      return;
    }
    const { width, height } = this.app.screen;
    const g = new Graphics();
    if (this.season === 'spring') g.ellipse(4, 3, 4, 2.5).fill({ color: 0xf6c1d0 });
    else if (this.season === 'summer') g.circle(4, 4, 3).fill({ color: 0xfff1a0 });
    else if (this.season === 'autumn') g.ellipse(5, 3, 5, 3).fill({ color: 0xd9822b });
    else g.circle(3, 3, 2.5).fill({ color: 0xffffff });
    const texture = this.app.renderer.generateTexture(g);
    this.ambientLayer.texture = texture;
    for (let i = 0; i < 50; i++) {
      this.ambientLayer.addParticle(
        new Particle({ texture, x: Math.random() * width, y: Math.random() * height, rotation: Math.random() * 6, alpha: 0.5 + Math.random() * 0.4 }),
      );
    }
    this.ambientLayer.update();
  }

  private tickAmbient(dt: number) {
    if (!this.ambientLayer?.particleChildren.length) return;
    const { width, height } = this.app.screen;
    const k = dt / 16.67;
    const t = performance.now() / 1000;
    const fireflies = this.season === 'summer';
    // Світлячки світять увечері й уночі, вдень — ледь помітний пух.
    const glow = fireflies ? (this.watch >= 2 ? 1 : 0.25) : 1;
    this.ambientLayer.particleChildren.forEach((p, i) => {
      const sway = Math.sin(t * 0.8 + i) * 0.5;
      p.x += (fireflies ? Math.sin(t * 0.5 + i * 3) * 0.4 : 0.35 + sway) * k;
      p.y += (fireflies ? Math.cos(t * 0.6 + i) * 0.3 : 0.45) * k;
      p.rotation += 0.01 * k;
      if (fireflies) (p as Particle).alpha = glow * (0.35 + 0.65 * Math.abs(Math.sin(t * 1.5 + i)));
      if (p.y > height + 10) p.y = -10;
      if (p.x > width + 10) p.x = -10;
      if (p.x < -10) p.x = width + 10;
      if (p.y < -10) p.y = height + 10;
    });
  }

  /** Рівні якості (SPEC 8.4): спершу частинки, потім шейдер туману. */
  private applyLevel(level: number) {
    if (level === this.level || !this.app?.renderer) {
      this.level = level;
      return;
    }
    this.level = level;
    this.fogLayer.filters = level >= 2 ? [this.fogBlur] : [this.fogBlur, this.fogFilter];
    // Шейдер сам робить туман напівпрозорим; без нього крізь маску теж має ледь проступати мапа.
    this.fogLayer.alpha = level >= 2 ? 0.7 : 1;
    this.setWeather(this.weather);
    this.spawnAmbient();
    if (import.meta.env.DEV) console.info(`[mr] якість мапи: рівень ${level}`);
  }

  /** Автоматичне зниження: середня частота кадрів за ~3 с нижче 45. */
  private watchFps(dtMs: number) {
    if (this.quality !== 'auto' || this.level >= 2) return;
    // Вкладка чи панель у фоні: браузер притримує кадри, і це не про слабкий пристрій.
    if (dtMs > 250 || document.visibilityState !== 'visible') return;
    this.fpsWindow.frames++;
    this.fpsWindow.ms += dtMs;
    if (this.fpsWindow.ms < 3000) return;
    const fps = (this.fpsWindow.frames * 1000) / this.fpsWindow.ms;
    this.fpsWindow = { frames: 0, ms: 0 };
    if (fps < 45) this.applyLevel(this.level + 1);
  }

  /** Дотик vs затискання на гексі; панорама пальцем гасить обидва. */
  private attachPress(node: Container, n: number) {
    let t0 = 0;
    let x0 = 0;
    let y0 = 0;
    let timer = 0;
    let held = false;
    let armed = false;
    node.on('pointerdown', (e: FederatedPointerEvent) => {
      t0 = performance.now();
      x0 = e.global.x;
      y0 = e.global.y;
      held = false;
      armed = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!armed || this.panned || this.pointers.size > 1) return;
        held = true;
        this.cb.onHexHold?.(n);
      }, HOLD_MS);
    });
    const cancel = () => {
      armed = false;
      window.clearTimeout(timer);
    };
    node.on('pointerupoutside', cancel);
    node.on('pointermove', (e: FederatedPointerEvent) => {
      if (Math.hypot(e.global.x - x0, e.global.y - y0) > MOVE_PX) cancel();
    });
    node.on('pointerup', (e: FederatedPointerEvent) => {
      const ok =
        armed && !held && !this.panned && performance.now() - t0 < HOLD_MS && Math.hypot(e.global.x - x0, e.global.y - y0) <= MOVE_PX;
      cancel();
      if (ok) this.cb.onHexTap?.(n);
    });
  }

  // ── Панорама і масштаб ─────────────────────────────────────

  private attachPanZoom(canvas: HTMLCanvasElement) {
    const down = (e: PointerEvent) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) this.panned = false;
      this.startGesture();
    };
    const move = (e: PointerEvent) => {
      if (!this.pointers.has(e.pointerId) || !this.gesture) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const { cx, cy, dist } = this.pointerCentre();
      const g = this.gesture;
      if (!this.panned && this.pointers.size === 1 && Math.hypot(cx - g.cx, cy - g.cy) < MOVE_PX) return;
      this.panned = true;
      if (this.pointers.size > 1 && g.dist > 0) {
        // Щипок: масштаб навколо центру пальців + зсув центру.
        this.zoomAround(g.scale * (dist / g.dist), g.cx, g.cy, g.panX, g.panY);
        this.pan.x += cx - g.cx;
        this.pan.y += cy - g.cy;
      } else {
        this.pan.x = g.panX + (cx - g.cx);
        this.pan.y = g.panY + (cy - g.cy);
      }
      this.applyView();
    };
    const up = (e: PointerEvent) => {
      if (!this.pointers.delete(e.pointerId)) return;
      this.startGesture();
      // Панорама завершилась — наступний дотик знову може бути «тапом».
      if (this.pointers.size === 0) setTimeout(() => (this.panned = false), 0);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      this.zoomAround(this.userScale * Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top, this.pan.x, this.pan.y);
      this.applyView();
    };
    canvas.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', wheel, { passive: false });
    this.cleanupDom = () => {
      canvas.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      canvas.removeEventListener('wheel', wheel);
    };
  }

  private pointerCentre() {
    const ps = [...this.pointers.values()];
    const rect = this.app.canvas.getBoundingClientRect();
    const cx = ps.reduce((s, p) => s + p.x, 0) / ps.length - rect.left;
    const cy = ps.reduce((s, p) => s + p.y, 0) / ps.length - rect.top;
    const dist = ps.length > 1 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : 0;
    return { cx, cy, dist };
  }

  private startGesture() {
    if (!this.pointers.size) {
      this.gesture = null;
      return;
    }
    const { cx, cy, dist } = this.pointerCentre();
    this.gesture = { cx, cy, dist, scale: this.userScale, panX: this.pan.x, panY: this.pan.y };
  }

  /** Масштаб навколо точки екрана: точка під пальцем лишається на місці. */
  private zoomAround(nextUser: number, sx: number, sy: number, panX: number, panY: number) {
    const clamped = Math.min(4, Math.max(0.7, nextUser));
    const { width, height } = this.app.screen;
    const ox = width / 2 + panX;
    const oy = height / 2 + panY;
    const k = clamped / this.userScale;
    this.pan.x = panX + (sx - ox) * (1 - k);
    this.pan.y = panY + (sy - oy) * (1 - k);
    this.userScale = clamped;
  }

  private applyView() {
    if (!this.app?.renderer) return;
    const { width, height } = this.app.screen;
    this.world.scale.set(this.fitScale * this.userScale);
    this.world.position.set(width / 2 + this.pan.x, height / 2 + this.pan.y);
  }

  private layout() {
    if (!this.app?.renderer) return;
    const { width, height } = this.app.screen;
    let radius = 0;
    for (const v of this.hexes.values()) radius = Math.max(radius, v.data.ring);
    const w = HEX_SIZE * (3 * radius + 2);
    const h = HEX_SIZE * Math.sqrt(3) * (2 * radius + 1);
    this.fitScale = Math.min(width / w, height / h) * 0.94;
    // Світло варти — фільтр на всій сцені. Без явної області він малює лише в межах вмісту
    // і зрізає розмитий туман рівною лінією там, де закінчуються крайні гекси.
    this.root.filterArea = new Rectangle(0, 0, width, height);
    this.vignette.width = width;
    this.vignette.height = height;
    this.applyView();
  }

  // ── Фішка групи, іскри ─────────────────────────────────────

  private buildParty() {
    const g = new Graphics()
      .circle(0, 3, 17)
      .fill({ color: 0x000000, alpha: 0.35 })
      .circle(-10, -12, 7)
      .fill({ color: 0xe0a83a })
      .stroke({ width: 2.5, color: 0x3a2a1e })
      .circle(10, -12, 7)
      .fill({ color: 0xe0a83a })
      .stroke({ width: 2.5, color: 0x3a2a1e })
      .circle(0, 0, 17)
      .fill({ color: 0xe0a83a })
      .stroke({ width: 3, color: 0x3a2a1e });
    const t = new Text({ text: 'Г', style: { fontFamily: 'Kurale', fontSize: 18, fill: 0x3a2a1e } });
    t.anchor.set(0.5);
    this.party.addChild(g, t);
  }

  private placeParty(n: number, animate: boolean) {
    const target = this.hexes.get(n);
    this.partyHex = n;
    if (!target) return;
    const to = { x: target.node.x, y: target.node.y - 8 };
    if (!animate) {
      this.party.position.set(to.x, to.y);
      return;
    }
    const from = { x: this.party.x, y: this.party.y };
    this.animate(550, (p) => {
      const e = easeInOut(p);
      this.party.x = from.x + (to.x - from.x) * e;
      this.party.y = from.y + (to.y - from.y) * e - Math.sin(p * Math.PI) * 30;
      this.party.scale.set(1 + Math.sin(p * Math.PI) * 0.15);
    });
  }

  private sparks(x: number, y: number) {
    for (let i = 0; i < 18; i++) {
      const s = new Graphics().circle(0, 0, 2 + Math.random() * 2).fill({ color: 0xffd27a });
      s.position.set(x, y);
      s.blendMode = 'add';
      this.fxLayer.addChild(s);
      const a = Math.random() * Math.PI * 2;
      const d = 40 + Math.random() * 50;
      this.animate(
        500 + Math.random() * 300,
        (p) => {
          s.x = x + Math.cos(a) * d * p;
          s.y = y + Math.sin(a) * d * p - 20 * p;
          s.alpha = 1 - p;
        },
        () => s.destroy(),
      );
    }
  }

  // ── Цикл кадру ─────────────────────────────────────────────

  private tick(dtMs: number) {
    const dt = Math.min(dtMs, 50);
    for (const tw of this.tweens.slice()) {
      tw.t += dt;
      const p = Math.min(1, tw.t / tw.ms);
      tw.step(p);
      if (p >= 1) {
        this.tweens.splice(this.tweens.indexOf(tw), 1);
        tw.done?.();
      }
    }
    this.fogFilter.resources.fogUniforms.uniforms.uTime += this.reducedMotion ? 0 : dt / 1000;
    if (this.matrixT < 1) this.matrixT = Math.min(1, this.matrixT + dt / 1500);
    this.lighting.matrix = this.currentMatrix();
    this.vignette.alpha += (this.vignetteTo - this.vignette.alpha) * Math.min(1, dt / 400);
    const torchTarget = this.watch === 3 ? 1 : this.watch === 2 ? 0.45 : 0;
    this.torch.alpha += (torchTarget - this.torch.alpha) * Math.min(1, dt / 500);
    this.torch.position.copyFrom(this.party.position);
    this.torch.scale.set(1.6 + Math.sin(performance.now() / 180) * 0.04);
    this.tickWeather(dt);
    this.tickAmbient(dt);
    this.watchFps(dtMs);
  }

  private tickWeather(dt: number) {
    if (this.weather === 'clear') return;
    const { width, height } = this.app.screen;
    const k = dt / 16.67;
    const snow = this.weather === 'snow';
    const vy = snow ? 1.1 : this.weather === 'storm' ? 15 : 11;
    const vx = snow ? 0 : this.weather === 'storm' ? -5.5 : -2.2;
    const now = performance.now() / 1000;
    for (const p of this.weatherLayer.particleChildren) {
      p.y += vy * k * (snow ? p.scaleX : 1);
      p.x += (snow ? Math.sin(now + p.y * 0.02) * 0.6 : vx) * k;
      if (p.y > height + 20) {
        p.y = -20;
        p.x = Math.random() * (width + 100);
      }
      if (p.x < -20) p.x += width + 40;
      if (p.x > width + 20) p.x -= width + 40;
    }
    if (this.weather === 'storm' && Math.random() < dt / 7000) {
      this.flash.clear().rect(0, 0, width, height).fill({ color: 0xffffff });
      this.animate(
        380,
        (p) => (this.flash.alpha = p < 0.15 ? 0.7 : 0.7 * (1 - p) * (p < 0.3 ? 0.4 : 1)),
        () => (this.flash.alpha = 0),
      );
    }
  }

  private animate(ms: number, step: (p: number) => void, done?: () => void) {
    this.tweens.push({ t: 0, ms, step, done });
  }

  private currentMatrix(): ColorMatrix {
    const e = easeInOut(this.matrixT);
    return this.matrixFrom.map((a, i) => a + (this.matrixTo[i] - a) * e) as ColorMatrix;
  }

  private makeRainTexture(): Texture {
    return this.app.renderer.generateTexture(new Graphics().rect(0, 0, 2, 18).fill({ color: 0xc8d6f0 }));
  }

  private makeSnowTexture(): Texture {
    return this.app.renderer.generateTexture(new Graphics().circle(3, 3, 3).fill({ color: 0xffffff }));
  }

  private makeRadialTexture(size: number, stops: [number, string][]): Texture {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [o, col] of stops) grad.addColorStop(o, col);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return Texture.from(c);
  }
}

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

/** Значок типу місцевості — заглушка до ваших PNG. */
function drawGlyph(g: Graphics, type: HexType) {
  const ink = { width: 2.5, color: 0x2b2016, alpha: 0.75 };
  if (type === 'forest') {
    for (const [x, y] of [[-18, -6], [0, -16], [18, -6], [-8, 12], [12, 12]]) {
      g.poly([x, y - 14, x - 9, y + 6, x + 9, y + 6]).fill({ color: 0x24452d }).stroke(ink);
    }
  } else if (type === 'river') {
    g.moveTo(-40, -10).bezierCurveTo(-15, -30, 5, 20, 40, 0).stroke({ width: 9, color: 0xa8d0e6, alpha: 0.9 });
    g.moveTo(-40, -10).bezierCurveTo(-15, -30, 5, 20, 40, 0).stroke({ ...ink, width: 1.5 });
  } else if (type === 'hills') {
    // Пологі горби з травою
    for (const [x, y, w] of [[-18, 6, 22], [10, -6, 26], [14, 16, 18]]) {
      g.moveTo(x - w, y).quadraticCurveTo(x, y - w * 0.9, x + w, y).stroke({ ...ink, width: 3 });
    }
  } else if (type === 'mountains') {
    // Скелясті вершини зі сніговими шапками
    for (const [x, y, h] of [[-16, 14, 34], [10, 14, 44], [28, 16, 26]]) {
      g.poly([x - h * 0.6, y, x, y - h, x + h * 0.6, y]).fill({ color: 0x6f6b66 }).stroke(ink);
      g.poly([x - h * 0.18, y - h * 0.7, x, y - h, x + h * 0.18, y - h * 0.7]).fill({ color: 0xf2efe8 });
    }
  } else if (type === 'swamp') {
    // Темна вода й очерет
    g.ellipse(-8, 8, 26, 9).fill({ color: 0x3c5a4c, alpha: 0.9 });
    g.ellipse(18, -6, 14, 6).fill({ color: 0x3c5a4c, alpha: 0.9 });
    for (const [x, y] of [[-26, 2], [-20, -2], [24, 4], [6, -14], [12, -16]]) {
      g.moveTo(x, y).lineTo(x + 1, y - 16).stroke(ink);
      g.ellipse(x + 1, y - 18, 2, 4).fill({ color: 0x6b4a2a });
    }
  } else {
    for (const [x, y] of [[-20, -8], [4, -18], [18, 6], [-6, 14], [-24, 16]]) {
      g.moveTo(x - 5, y).lineTo(x - 2, y - 8).moveTo(x, y).lineTo(x, y - 10).moveTo(x + 5, y).lineTo(x + 2, y - 8).stroke(ink);
    }
  }
}

/** Позначка ключового місця у верхній частині гекса. */
function drawMarker(g: Graphics, m: HexMarker) {
  const y = -HEX_SIZE * 0.5;
  const ink = { width: 2.5, color: 0x3a2a1e };
  if (m === 'home' || m === 'settlement') {
    const big = m === 'home' ? 1.25 : 1;
    g.rect(-10 * big, y - 2, 20 * big, 14 * big).fill({ color: 0xf2e6c9 }).stroke(ink);
    g.poly([-14 * big, y - 2, 0, y - 16 * big, 14 * big, y - 2]).fill({ color: 0xe0a83a }).stroke(ink);
  } else if (m === 'mainSite' || m === 'sideSite') {
    const fill = m === 'mainSite' ? 0x9e2b25 : 0x3a2a1e;
    g.circle(0, y + 2, 13).fill({ color: fill }).stroke({ width: 2.5, color: 0xf2e6c9 });
    g.rect(-5, y - 2, 10, 13).fill({ color: 0xf2e6c9 });
    g.circle(0, y - 2, 5).fill({ color: 0xf2e6c9 });
  } else {
    g.poly([-13, y + 10, 0, y - 10, 13, y + 10]).fill({ color: 0x3f6b4a }).stroke(ink);
  }
}
