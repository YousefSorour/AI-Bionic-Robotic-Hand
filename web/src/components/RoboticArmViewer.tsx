"use client";

import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Environment, Grid, Lightformer, OrbitControls } from "@react-three/drei";
import * as THREE from "three";

export interface RoboticArmViewerProps {
  /** Flexion percentages [thumb, index, middle, ring, little] in 0..100 */
  pose: number[];
  /** Device state for status LED ring */
  deviceState?: "idle" | "executing" | "estop" | "error";
  online?: boolean;
}

interface FingerProps {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  flexTarget: number; // 0..100
  isThumb?: boolean;
}

const METAL_DARK = "#1B485B";
const METAL_SHELL = "#DBD5D5";
const JOINT_SILVER = "#8EB2C2";
const CYAN_HEX = "#548DA8";

function ArticulatedFinger({ position, rotation = [0, 0, 0], scale = 1, flexTarget, isThumb = false }: FingerProps) {
  const mcpRef = useRef<THREE.Group>(null);
  const pipRef = useRef<THREE.Group>(null);
  const dipRef = useRef<THREE.Group>(null);
  const smoothFlex = useRef(0);

  useFrame((_, delta) => {
    const clamped = Math.max(0, Math.min(100, flexTarget)) / 100;
    smoothFlex.current = THREE.MathUtils.damp(smoothFlex.current, clamped, 9, delta);
    const f = smoothFlex.current;

    if (isThumb) {
      // Thumb folds inward across the palm with opposition yaw + flexion pitch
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
      {/* Knuckle hinge pin */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.068 * scale, 0.068 * scale, w * 1.15, 16]} />
        <meshStandardMaterial color={CYAN_HEX} metalness={0.7} roughness={0.28} />
      </mesh>

      {/* Proximal phalanx */}
      <group ref={mcpRef}>
        <mesh position={[0, pLen / 2, 0]} castShadow>
          <boxGeometry args={[w, pLen, w * 0.92]} />
          <meshStandardMaterial color={METAL_SHELL} metalness={0.18} roughness={0.36} />
        </mesh>
        {/* Dorsal tendon spine */}
        <mesh position={[0, pLen / 2, -w * 0.42]}>
          <boxGeometry args={[w * 0.35, pLen * 0.84, 0.025]} />
          <meshStandardMaterial color={CYAN_HEX} emissive={CYAN_HEX} emissiveIntensity={0.45} metalness={0.4} roughness={0.3} />
        </mesh>

        {/* PIP joint */}
        <group position={[0, pLen, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.056 * scale, 0.056 * scale, w * 1.1, 16]} />
            <meshStandardMaterial color={CYAN_HEX} metalness={0.7} roughness={0.28} />
          </mesh>

          <group ref={pipRef}>
            <mesh position={[0, mLen / 2, 0]} castShadow>
              <boxGeometry args={[w * 0.9, mLen, w * 0.86]} />
              <meshStandardMaterial color={METAL_SHELL} metalness={0.2} roughness={0.38} />
            </mesh>

            {/* DIP joint */}
            <group position={[0, mLen, 0]}>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.046 * scale, 0.046 * scale, w * 1.0, 14]} />
                <meshStandardMaterial color={CYAN_HEX} metalness={0.7} roughness={0.28} />
              </mesh>

              <group ref={dipRef}>
                <mesh position={[0, dLen / 2, 0]} castShadow>
                  <boxGeometry args={[w * 0.8, dLen, w * 0.78]} />
                  <meshStandardMaterial color={METAL_SHELL} metalness={0.18} roughness={0.36} />
                </mesh>
                {/* Fingertip tactile pad */}
                <mesh position={[0, dLen * 0.88, w * 0.16]}>
                  <boxGeometry args={[w * 0.65, dLen * 0.25, w * 0.5]} />
                  <meshStandardMaterial color={METAL_DARK} metalness={0.3} roughness={0.6} />
                </mesh>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

function RoboticHandMesh({ pose, deviceState = "idle", online = false }: RoboticArmViewerProps) {
  const rootRef = useRef<THREE.Group>(null);
  const wristRef = useRef<THREE.Group>(null);

  const ledColor =
    deviceState === "estop" || deviceState === "error"
      ? "#EF4444"
      : online
        ? "#10B981"
        : "#8EB2C2";

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const avgFlex = pose.reduce((a, b) => a + b, 0) / 500;
    if (wristRef.current) {
      // Subtle kinematic pitch/breathing response synced to finger actuation
      const targetPitch = avgFlex * 0.12 + Math.sin(t * 1.3) * 0.018;
      wristRef.current.rotation.x = THREE.MathUtils.damp(wristRef.current.rotation.x, targetPitch, 5, delta);
    }
  });

  return (
    <group ref={rootRef} position={[0, -1.05, 0]} rotation={[0.08, -0.35, 0]}>
      {/* Base pedestal */}
      <mesh position={[0, -0.78, 0]} receiveShadow>
        <cylinderGeometry args={[0.72, 0.84, 0.16, 32]} />
        <meshStandardMaterial color="#082130" metalness={0.8} roughness={0.35} />
      </mesh>
      <mesh position={[0, -0.69, 0]}>
        <torusGeometry args={[0.73, 0.014, 12, 48]} />
        <meshStandardMaterial color={ledColor} emissive={ledColor} emissiveIntensity={1.2} />
      </mesh>

      {/* Forearm chassis (houses 5 MG995R servo channels) */}
      <mesh position={[0, -0.1, 0]} castShadow>
        <cylinderGeometry args={[0.36, 0.48, 1.25, 24]} />
        <meshStandardMaterial color={METAL_DARK} metalness={0.75} roughness={0.32} />
      </mesh>

      {/* 5 visible forearm servo tendon rails */}
      {[-0.2, -0.1, 0, 0.1, 0.2].map((x, idx) => (
        <mesh key={idx} position={[x, -0.05, 0.36 - Math.abs(x) * 0.45]}>
          <boxGeometry args={[0.032, 1.05, 0.035]} />
          <meshStandardMaterial color={JOINT_SILVER} metalness={0.85} roughness={0.25} />
        </mesh>
      ))}

      {/* Forearm status telemetry strip */}
      <mesh position={[0, -0.05, -0.38]}>
        <boxGeometry args={[0.1, 0.72, 0.03]} />
        <meshStandardMaterial color={ledColor} emissive={ledColor} emissiveIntensity={1.4} />
      </mesh>

      {/* Wrist collar + articulated hand */}
      <group ref={wristRef} position={[0, 0.62, 0]}>
        <mesh>
          <cylinderGeometry args={[0.34, 0.36, 0.16, 24]} />
          <meshStandardMaterial color={JOINT_SILVER} metalness={0.88} roughness={0.22} />
        </mesh>

        {/* Palm body */}
        <mesh position={[0, 0.48, 0]} castShadow>
          <boxGeometry args={[0.96, 0.84, 0.26]} />
          <meshStandardMaterial color={METAL_SHELL} metalness={0.18} roughness={0.36} />
        </mesh>

        {/* Palm inner telemetry core */}
        <mesh position={[0, 0.46, 0.135]}>
          <cylinderGeometry args={[0.11, 0.11, 0.02, 24]} />
          <meshStandardMaterial color={ledColor} emissive={ledColor} emissiveIntensity={1.6} />
        </mesh>

        {/* Knuckle bridge */}
        <mesh position={[0, 0.9, 0]} castShadow>
          <boxGeometry args={[0.98, 0.12, 0.28]} />
          <meshStandardMaterial color={JOINT_SILVER} metalness={0.45} roughness={0.3} />
        </mesh>

        {/* 5 articulated digits: [thumb, index, middle, ring, little] */}
        <ArticulatedFinger
          position={[-0.52, 0.3, 0.06]}
          rotation={[0, 0.35, 0.62]}
          scale={0.88}
          flexTarget={pose[0] ?? 0}
          isThumb
        />
        <ArticulatedFinger position={[-0.36, 0.96, 0]} scale={0.96} flexTarget={pose[1] ?? 0} />
        <ArticulatedFinger position={[-0.12, 0.98, 0]} scale={1.04} flexTarget={pose[2] ?? 0} />
        <ArticulatedFinger position={[0.13, 0.96, 0]} scale={0.95} flexTarget={pose[3] ?? 0} />
        <ArticulatedFinger position={[0.36, 0.92, 0]} scale={0.82} flexTarget={pose[4] ?? 0} />
      </group>
    </group>
  );
}

export default function RoboticArmViewer({ pose, deviceState = "idle", online = false }: RoboticArmViewerProps) {
  return (
    <div className="viewer-canvas-wrap">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0.6, 0.75, 4.15], fov: 40 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
      >
        <color attach="background" args={["#041A28"]} />
        <fog attach="fog" args={["#041A28", 7, 15]} />

        <ambientLight intensity={0.5} />
        <directionalLight position={[4, 6, 5]} intensity={1.65} color="#DBD5D5" castShadow />
        <directionalLight position={[-4, 3, -3]} intensity={1.3} color="#548DA8" />
        <pointLight position={[0, -0.5, 2.5]} intensity={0.8} color="#8EB2C2" />

        {/* Procedural studio reflections (zero external network HDRI dependency) */}
        <Environment resolution={128}>
          <Lightformer form="rect" intensity={2.2} position={[0, 5, 2]} rotation={[Math.PI / 2, 0, 0]} scale={[6, 2, 1]} color="#DBD5D5" />
          <Lightformer form="rect" intensity={1.8} position={[-5, 2, -2]} rotation={[0, Math.PI / 2, 0]} scale={[4, 3, 1]} color="#548DA8" />
          <Lightformer form="rect" intensity={1.4} position={[5, 1, 2]} rotation={[0, -Math.PI / 2, 0]} scale={[4, 3, 1]} color="#8EB2C2" />
        </Environment>

        <RoboticHandMesh pose={pose} deviceState={deviceState} online={online} />

        <ContactShadows position={[0, -1.89, 0]} opacity={0.5} scale={6} blur={2.4} far={3} />
        <Grid
          position={[0, -1.9, 0]}
          args={[16, 16]}
          cellSize={0.5}
          cellThickness={0.5}
          cellColor="#0f3244"
          sectionSize={2}
          sectionThickness={1}
          sectionColor="#1B485B"
          fadeDistance={11}
          infiniteGrid
        />

        <OrbitControls
          enablePan={false}
          enableDamping
          dampingFactor={0.07}
          minDistance={2.8}
          maxDistance={7.0}
          minPolarAngle={0.35}
          maxPolarAngle={Math.PI * 0.56}
          target={[0, 0.1, 0]}
        />
      </Canvas>
    </div>
  );
}
