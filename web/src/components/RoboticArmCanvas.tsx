"use client";

import { type ComponentRef, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Environment, Grid, Lightformer, OrbitControls } from "@react-three/drei";
import * as THREE from "three";

export interface RoboticArmCanvasProps {
  /** Flexion percentages [thumb, index, middle, ring, little] in 0..100 */
  pose: number[];
  /** Device state for subtle joint/status indicator */
  deviceState?: "idle" | "executing" | "estop" | "error";
  online?: boolean;
  activeGestureId?: string;
  theme?: "light" | "dark";
}

interface Palette {
  bg: string;
  chassis: string;
  phalanx: string;
  joint: string;
  pad: string;
  rail: string;
  base: string;
  accent: string;
  gridCell: string;
  gridSection: string;
}

const PALETTES: Record<"light" | "dark", Palette> = {
  light: {
    bg: "#F4F4F5",
    chassis: "#3F3F46",
    phalanx: "#52525B",
    joint: "#71717A",
    pad: "#18181B",
    rail: "#27272A",
    base: "#27272A",
    accent: "#007A8C",
    gridCell: "#D4D4D8",
    gridSection: "#A1A1AA",
  },
  dark: {
    bg: "#0D0D10",
    chassis: "#E4E4E7",
    phalanx: "#F4F4F5",
    joint: "#A1A1AA",
    pad: "#52525B",
    rail: "#A1A1AA",
    base: "#D4D4D8",
    accent: "#00F0FF",
    gridCell: "#27272A",
    gridSection: "#3F3F46",
  },
};

interface FingerProps {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  flexTarget: number;
  isThumb?: boolean;
  palette: Palette;
}

function ArticulatedFinger({
  position,
  rotation = [0, 0, 0],
  scale = 1,
  flexTarget,
  isThumb = false,
  palette,
}: FingerProps) {
  const mcpRef = useRef<THREE.Group>(null);
  const pipRef = useRef<THREE.Group>(null);
  const dipRef = useRef<THREE.Group>(null);
  const smoothFlex = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const clamped = Math.max(0, Math.min(100, flexTarget)) / 100;
    smoothFlex.current = THREE.MathUtils.damp(smoothFlex.current, clamped, 6.5, dt);
    const f = smoothFlex.current;

    if (isThumb) {
      if (mcpRef.current) {
        mcpRef.current.rotation.z = f * 0.72;
        mcpRef.current.rotation.x = f * 0.55;
      }
      if (pipRef.current) pipRef.current.rotation.x = f * 0.95;
      if (dipRef.current) dipRef.current.rotation.x = f * 0.75;
    } else {
      if (mcpRef.current) mcpRef.current.rotation.x = f * 1.15;
      if (pipRef.current) pipRef.current.rotation.x = f * 1.25;
      if (dipRef.current) dipRef.current.rotation.x = f * 0.9;
    }
  });

  const pLen = 0.44 * scale;
  const mLen = 0.34 * scale;
  const dLen = 0.27 * scale;
  const w = 0.145 * scale;

  return (
    <group position={position} rotation={rotation}>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.064 * scale, 0.064 * scale, w * 1.18, 16]} />
        <meshStandardMaterial color={palette.joint} metalness={0.55} roughness={0.28} />
      </mesh>

      <group ref={mcpRef}>
        <mesh position={[0, pLen / 2, 0]} castShadow>
          <boxGeometry args={[w, pLen, w * 0.92]} />
          <meshStandardMaterial color={palette.phalanx} metalness={0.48} roughness={0.32} />
        </mesh>
        <mesh position={[0, pLen / 2, -w * 0.45]}>
          <boxGeometry args={[w * 0.28, pLen * 0.84, 0.018]} />
          <meshStandardMaterial color={palette.accent} metalness={0.45} roughness={0.32} />
        </mesh>

        <group position={[0, pLen, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.054 * scale, 0.054 * scale, w * 1.12, 16]} />
            <meshStandardMaterial color={palette.joint} metalness={0.55} roughness={0.28} />
          </mesh>

          <group ref={pipRef}>
            <mesh position={[0, mLen / 2, 0]} castShadow>
              <boxGeometry args={[w * 0.9, mLen, w * 0.86]} />
              <meshStandardMaterial color={palette.phalanx} metalness={0.48} roughness={0.32} />
            </mesh>

            <group position={[0, mLen, 0]}>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.044 * scale, 0.044 * scale, w * 1.02, 14]} />
                <meshStandardMaterial color={palette.joint} metalness={0.55} roughness={0.28} />
              </mesh>

              <group ref={dipRef}>
                <mesh position={[0, dLen / 2, 0]} castShadow>
                  <boxGeometry args={[w * 0.8, dLen, w * 0.78]} />
                  <meshStandardMaterial color={palette.phalanx} metalness={0.48} roughness={0.32} />
                </mesh>
                <mesh position={[0, dLen * 0.88, w * 0.16]}>
                  <boxGeometry args={[w * 0.64, dLen * 0.24, w * 0.48]} />
                  <meshStandardMaterial color={palette.pad} metalness={0.35} roughness={0.7} />
                </mesh>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

function RoboticHandAssembly({
  pose,
  deviceState = "idle",
  online = false,
  activeGestureId = "OPEN_HAND",
  palette,
}: RoboticArmCanvasProps & { palette: Palette }) {
  const assemblyRef = useRef<THREE.Group>(null);
  const wristRef = useRef<THREE.Group>(null);
  const avgRef = useRef(0);

  const indicatorColor =
    online && (deviceState === "estop" || deviceState === "error")
      ? "#EF4444"
      : online
        ? "#10B981"
        : palette.accent;

  const isStandby = deviceState === "idle" || activeGestureId === "OPEN_HAND";

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const avgFlex = pose.reduce((a, b) => a + b, 0) / 500;
    avgRef.current = THREE.MathUtils.damp(avgRef.current, avgFlex, 5, dt);
    const breathAmp = isStandby ? 0.015 : 0.004;
    if (wristRef.current) {
      wristRef.current.rotation.x = avgRef.current * 0.1 + Math.sin(t * 1.15) * breathAmp;
    }
    if (assemblyRef.current) {
      assemblyRef.current.rotation.y = -0.34 + Math.sin(t * 0.75) * (isStandby ? 0.015 : 0);
    }
  });

  return (
    <group ref={assemblyRef} position={[0, -1.02, 0]} rotation={[0.08, -0.34, 0]}>
      <mesh position={[0, -0.78, 0]} receiveShadow>
        <cylinderGeometry args={[0.72, 0.82, 0.14, 32]} />
        <meshStandardMaterial color={palette.base} metalness={0.45} roughness={0.34} />
      </mesh>
      <mesh position={[0, -0.7, 0]}>
        <torusGeometry args={[0.72, 0.011, 10, 48]} />
        <meshStandardMaterial color={indicatorColor} metalness={0.45} roughness={0.3} />
      </mesh>

      <mesh position={[0, -0.1, 0]} castShadow>
        <cylinderGeometry args={[0.35, 0.46, 1.24, 24]} />
        <meshStandardMaterial color={palette.chassis} metalness={0.48} roughness={0.32} />
      </mesh>

      {[-0.2, -0.1, 0, 0.1, 0.2].map((x, idx) => (
        <mesh key={idx} position={[x, -0.05, 0.35 - Math.abs(x) * 0.45]}>
          <boxGeometry args={[0.028, 1.04, 0.03]} />
          <meshStandardMaterial color={palette.rail} metalness={0.55} roughness={0.28} />
        </mesh>
      ))}

      <mesh position={[0, -0.05, -0.37]}>
        <boxGeometry args={[0.07, 0.7, 0.02]} />
        <meshStandardMaterial color={indicatorColor} metalness={0.4} roughness={0.3} />
      </mesh>

      <group ref={wristRef} position={[0, 0.62, 0]}>
        <mesh>
          <cylinderGeometry args={[0.33, 0.35, 0.16, 24]} />
          <meshStandardMaterial color={palette.joint} metalness={0.55} roughness={0.28} />
        </mesh>

        <mesh position={[0, 0.48, 0]} castShadow>
          <boxGeometry args={[0.96, 0.84, 0.26]} />
          <meshStandardMaterial color={palette.chassis} metalness={0.48} roughness={0.32} />
        </mesh>

        <mesh position={[0, 0.46, 0.135]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 0.015, 24]} />
          <meshStandardMaterial color={indicatorColor} metalness={0.45} roughness={0.3} />
        </mesh>

        <mesh position={[0, 0.9, 0]} castShadow>
          <boxGeometry args={[0.98, 0.11, 0.28]} />
          <meshStandardMaterial color={palette.joint} metalness={0.55} roughness={0.28} />
        </mesh>

        <ArticulatedFinger
          position={[-0.52, 0.3, 0.06]}
          rotation={[0, 0.35, 0.62]}
          scale={0.88}
          flexTarget={pose[0] ?? 0}
          isThumb
          palette={palette}
        />
        <ArticulatedFinger position={[-0.36, 0.96, 0]} scale={0.96} flexTarget={pose[1] ?? 0} palette={palette} />
        <ArticulatedFinger position={[-0.12, 0.98, 0]} scale={1.04} flexTarget={pose[2] ?? 0} palette={palette} />
        <ArticulatedFinger position={[0.13, 0.96, 0]} scale={0.95} flexTarget={pose[3] ?? 0} palette={palette} />
        <ArticulatedFinger position={[0.36, 0.92, 0]} scale={0.82} flexTarget={pose[4] ?? 0} palette={palette} />
      </group>
    </group>
  );
}

export default function RoboticArmCanvas({
  pose,
  deviceState = "idle",
  online = false,
  activeGestureId = "OPEN_HAND",
  theme = "light",
}: RoboticArmCanvasProps) {
  const palette = PALETTES[theme];
  const orbitRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const orbitTelemetryRef = useRef<HTMLDivElement>(null);

  const handleOrbitChange = () => {
    const ctrl = orbitRef.current;
    const label = orbitTelemetryRef.current;
    if (!ctrl || !label) return;
    const azDeg = Math.round(THREE.MathUtils.radToDeg(ctrl.getAzimuthalAngle()));
    const elDeg = Math.round(90 - THREE.MathUtils.radToDeg(ctrl.getPolarAngle()));
    label.textContent = `60 FPS • DETERMINISTIC • AZ ${azDeg}° EL ${elDeg}°`;
  };

  return (
    <div className="viewer-frame">
      <span className="hud-bracket tl" aria-hidden="true" />
      <span className="hud-bracket tr" aria-hidden="true" />
      <span className="hud-bracket bl" aria-hidden="true" />
      <span className="hud-bracket br" aria-hidden="true" />

      <div className="hud-corner hud-top-left mono">VIEWPORT // 3D KINEMATICS</div>
      <div className="hud-corner hud-top-right mono">{activeGestureId}</div>
      <div ref={orbitTelemetryRef} className="hud-corner hud-bottom-left mono">
        60 FPS • DETERMINISTIC
      </div>
      <div className="hud-corner hud-bottom-right mono">DRAG TO ROTATE • ZOOM</div>

      <Canvas
        shadows
        dpr={[1, 2]}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
        camera={{ position: [0.72, 0.42, 5.65], fov: 40 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
      >
        <color attach="background" args={[palette.bg]} />
        <fog attach="fog" args={[palette.bg, 10, 22]} />

        <ambientLight intensity={theme === "light" ? 0.68 : 0.95} />
        <directionalLight position={[4, 6, 5]} intensity={theme === "light" ? 1.8 : 2.1} color="#FFFFFF" castShadow />
        <directionalLight position={[-4, 3, -4]} intensity={theme === "light" ? 1.15 : 1.5} color="#E4E4E7" />
        <directionalLight position={[0, 2, -5]} intensity={0.75} color={palette.accent} />

        <Environment resolution={256} frames={1} environmentIntensity={theme === "light" ? 0.55 : 0.85}>
          <Lightformer form="rect" intensity={2.4} position={[0, 5, 2]} rotation={[Math.PI / 2, 0, 0]} scale={[8, 4, 1]} color="#FFFFFF" />
          <Lightformer form="rect" intensity={1.8} position={[0, 1.5, 6]} rotation={[0, 0, 0]} scale={[7, 5, 1]} color="#FFFFFF" />
          <Lightformer form="rect" intensity={1.8} position={[-5, 2, 2]} rotation={[0, Math.PI / 2, 0]} scale={[6, 4, 1]} color="#F4F4F5" />
          <Lightformer form="rect" intensity={1.6} position={[5, 1.5, 2]} rotation={[0, -Math.PI / 2, 0]} scale={[6, 4, 1]} color="#F4F4F5" />
          <Lightformer form="rect" intensity={1.2} position={[0, -2, 4]} rotation={[-Math.PI / 2, 0, 0]} scale={[8, 4, 1]} color="#D4D4D8" />
        </Environment>

        <RoboticHandAssembly
          pose={pose}
          deviceState={deviceState}
          online={online}
          activeGestureId={activeGestureId}
          palette={palette}
        />

        <ContactShadows
          frames={1}
          resolution={256}
          position={[0, -1.89, 0]}
          opacity={theme === "light" ? 0.35 : 0.55}
          scale={10}
          blur={2.2}
          far={4}
        />
        <Grid
          position={[0, -1.9, 0]}
          args={[16, 16]}
          cellSize={0.5}
          cellThickness={0.55}
          cellColor={palette.gridCell}
          sectionSize={2.5}
          sectionThickness={1}
          sectionColor={palette.gridSection}
          fadeDistance={18}
          fadeStrength={1.5}
          infiniteGrid
        />

        <OrbitControls
          ref={orbitRef}
          onChange={handleOrbitChange}
          enablePan={false}
          enableDamping
          dampingFactor={0.07}
          minDistance={2.8}
          maxDistance={9.5}
          minPolarAngle={0.35}
          maxPolarAngle={Math.PI * 0.56}
          target={[0, -0.1, 0]}
        />
      </Canvas>
    </div>
  );
}
