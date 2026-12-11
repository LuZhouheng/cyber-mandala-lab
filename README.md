# 千手算龛 · Cyber-Mandala Rig (`v1.2.0`)

**LUZHOUHENG (卢周亨) 2014–2026+ Interactive 3D Portfolio Showcase**

> 39-bone (`uBoneMat[48]`) CNC-machined 3/4-segment organic articulated cyber-shrine totem (**`2,242,844`** effective triangles baked to binary `THB2` with continuous `16×20` lofted hulls, 32-seg titanium rings, satin brushed `#BCC7D9` PBR & micro-anodized `2048px` Sobel maps), 2.5× mobile Retina DPR + anti-ringing 3×3 micro-sharpen, touch-drag 3D orbit, curved 3D cinema wall with 8-work Highlight Reel (`8s`), `8,000` SDF micro-dots + `2,521` 1px hairlines, 3 live color-grading editions, and zero-asset procedural Web Audio BGM & SFX — booting in **`23.0 ms`** cold (`21.67 ms` cached mean) at **`60 FPS`**.

- **Live Online / 在线体验**: **https://luzhouheng.github.io/cyber-mandala-lab/**
- **3-Edition Direct Links / 三色主题直达**:
  - **冰川克莱因 Glacial Cobalt (Default · 108 BPM)**: [`?palette=cobalt`](https://luzhouheng.github.io/cyber-mandala-lab/?palette=cobalt)
  - **暗夜青瓷 Nocturne Jade (96 BPM)**: [`?palette=jade`](https://luzhouheng.github.io/cyber-mandala-lab/?palette=jade)
  - **石墨酸黄 Graphite Acid (118 BPM)**: [`?palette=acid`](https://luzhouheng.github.io/cyber-mandala-lab/?palette=acid)

---

## Visual Preview · 实机画面

| Glacial Cobalt (Desktop `1440×900`) | 3/4-Segment Articulated Linkages (Macro) |
| :---: | :---: |
| ![Glacial Cobalt Hero](./docs/hero-cobalt.png) | ![Articulated Joints Macro](./docs/joints-macro.png) |

| Nocturne Jade (Mobile Portrait `390×844`) | Responsive Portrait Hero & Works (`390×844`) |
| :---: | :---: |
| ![Nocturne Jade Mobile](./docs/mobile-jade.png) | ![Mobile Portrait Hero](./docs/mobile-hero.png) |

| Nocturne Jade (Desktop `1440×900`) | Mobile Portrait Works & Reel (`390×844`) |
| :---: | :---: |
| ![Nocturne Jade Hero](./docs/hero-jade.png) | ![Mobile Works Wall](./docs/mobile-works.png) |

---

## Architecture & Craft Highlights · 架构与精工亮点

- **39-Bone 3/4-Segment Organic Articulated Rig (`scripts/bake-totem.mjs`, `src/scene/totem.ts`)**:
  - **6 Asymmetric Kinetic Archetypes (`3.44×` span ratio, `9.38×` cross-arm caliber contrast `0.300m` vs `0.032m`)**:
    - `Arm 0` (`projector`, `4` segments, `4.53m`, `5.68×` taper): heavy crane-neck S-cantilever with rear counterweight keel & twin-quill gimbal wrist
    - `Arm 1` (`niche`, `3` segments, `2.55m`): counterweighted shoulder crane (`r=0.300m`) holding the ceramic shrine arch
    - `Arm 2` (`twin`, `3` segments, `1.82m`): folded praying-mantis Z-bend optical turret with bell-crank rocker
    - `Arm 3` (`ring`, `4` segments, `5.16m`, `7.14×` taper): sweeping dragonfly wing tapering from muscular shoulder to gossamer dual-wire halo suspension
    - `Arm 4` (`reticle`, `3` segments, `1.50m`): watchmaker micro-loupe (`r=0.032m` needle wrist)
    - `Arm 5` (`flood`, `3` segments, `3.38m`): excavator-grade lower buttress arm
  - **Visible Mechanical Transmission & Cascaded Spring Kinematics (`src/scene/Stage.ts`)**: twin parallel pantograph push-rods, dual opposing hydraulic actuators, proportional harmonic-drive rotary drums (`gearTooth` + `vernierPin` + `hexBolt`), sweeping catenary braided tendon cables, and mass-weighted phase-lagged secondary springs across all 39 bones.
- **Offline `THB2` Binary Baking + CNC Satin Titanium PBR (`src/scene/bakedRig.ts`, `src/palettes.ts`, `src/scene/post.ts`)**:
  - Bakes continuous `16×20` `smoothLoftLimb` hulls, `32`-seg `opticRing` bearing collars, `36`-seg harmonic drums, and `24`-seg CNC spine into `totem-l0.bin` (`441.2 KB`) and `totem-hi.bin` (`3,522.7 KB`, `14,432` bone-indexed GPU instances across `16,458` parts), paired with brushed titanium-silver Cobalt trim (`#BCC7D9`, `0.86 / 0.22`), `2.5×` mobile Retina DPR, and clamped 3×3 optical micro-sharpening.
- **Mobile-First Vertical Cinema Overhaul & Touch Orbit (`v1.2.0`)**:
  - Golden architectural portrait distance (`z=26.5` / `detail z=11.4`), 3-tier vertical `AI / AGENT / 算龛 RIG` Swiss poster with concentric floor compass hairlines, zero chopped-TV in `WATCH` + cleanly framed full 3D cinema wall in `WORKS`, spring-damped single-finger 3D orbit with live arm tracking, and `34px` top-right glass command capsule (`100dvh` safe-area).
- **Graphic Construction Field & 3-Edition Color Grading (`src/scene/graphicField.ts`, `src/palettes.ts`)**:
  - `8,000` GPU SDF needle micro-dots + `2,521` 1px engineering hairlines + `4` live sapphire planetary gear cutaways + `<1 ms` live switching across Cobalt, Jade, and Acid.
- **Curved 3D Cinema Wall, Highlight Reel & Detail Theater (`src/scene/screens.ts`, `src/ui/`)**:
  - `31` curated works (`2014–2026+`) across 4 strands (`AI`, `3D`, `Game`, `Field`), algorithmic `8`-work flagship video `HIGHLIGHT_REEL` auto-cycling every `8s` with GLSL horizontal slice-tear transitions, desktop floating theater drawer, and `<860px` unified mobile bottom sheet.
- **Zero-Asset Procedural Web Audio BGM & SFX (`src/audio.ts`)**:
  - Real-time Web Audio synthesizer locked to palette mood (`cobalt 108 / jade 96 / acid 118 BPM`), stereo ping-pong delay, `DynamicsCompressor`, `420 Hz` low-pass dive filter in `ABOUT`, and 6 tactile UI/rig SFX.

---

## Verified Performance · Chrome ANGLE Metal 实测指标

| Metric | Measured Result |
| :--- | :--- |
| Cold First Paint (`firstFrameMs`) | **`23.0 ms`** (`gl 8.6` + `build 6.8` + `render0 7.6`) |
| Cached Mean First Paint | **`21.67 ms`** |
| Effective Triangles | **`2,242,844`** (`14,432` instances / `16,458` parts) |
| Draw Calls / Frame Rate | **`100` draw calls** · **`60 FPS`** locked |
| Micro-Dots / Hairlines | **`8,000` points** · **`2,521` segments** |
| Arm Articulation / Caliber Contrast | **`4` segments max (`39` bones)** · **`9.38×` caliber** · **`3.44×` span** |
| Automated 13-Gate QA (`audit-app.mjs`) | **`13/13 PASS`** (`0` console errors, `aval.mp4 readyState=4`) |

---

## Controls & Local Development · 交互快捷键与本地运行

- **`1`–`4`**: Switch camera presets (`CAM 01 WATCH` / `CAM 02 WORKS` / `CAM 03 JOINTS` / `CAM 04 NEXUS`)
- **`C`**: Cycle 3 color grading & generative BGM editions (`cobalt` / `jade` / `acid`)
- **Bottom-right `SOUND OFF`**: Toggle procedural Web Audio BGM & tactile SFX (`ABOUT` view applies `420 Hz` low-pass filter)
- **`←` / `→` / Wheel / Swipe**: Scrub 31-work timeline rail · **`Enter` / `Space`**: Open Detail Theater · **`Esc` / empty canvas click**: Close
- **`Shift+D` / `?debug`**: Open Art-Director live parameter & telemetry panel

```bash
npm install
npm run dev                  # Local dev server
npm run bake                 # Re-bake THB2 binaries + 2048px Sobel PBR maps
npm run typecheck && npm run build
```
