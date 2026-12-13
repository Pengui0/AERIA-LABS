"use client";

import { useLayoutEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { Canvas, useThree } from "@react-three/fiber";
import { Edges, OrbitControls } from "@react-three/drei";
import { animate, spring, stagger, type JSAnimation, type Target } from "animejs";
import * as THREE from "three";

const MM_TO_M = 0.001;
const mm = (valueMm: number): number => valueMm * MM_TO_M;

// All room & furniture dimensions in integer millimetres (1 Three.js unit = 1 m).
const ROOM_WIDTH_MM = 3600;
const ROOM_DEPTH_MM = 4200;
const WALL_HEIGHT_MM = 2800;
const WALL_THICKNESS_MM = 150;
const DOOR_GAP_MM = 900;
const DOOR_RIGHT_JAMB_MM = 200;

const BED_WIDTH_MM = 1600;
const BED_DEPTH_MM = 2000;
const BED_HEIGHT_MM = 500;

const WARDROBE_WIDTH_MM = 600;
const WARDROBE_DEPTH_MM = 1800;
const WARDROBE_HEIGHT_MM = 2100;

const FURNITURE_DROP_OFFSET_MM = 1200;

const CAMERA_ORBIT_RADIUS_M = 5.6;
const CAMERA_ELEVATION_M = 4.3;
const CAMERA_TARGET_Y_M = 0.65;
const INITIAL_ORBIT_ANGLE = Math.PI * 0.28;

const SCENE_BG = "#070709";

export interface RoomSceneProps {
  className?: string;
}

function BedroomModel() {
  const { camera } = useThree();

  const northWallRef = useRef<THREE.Group | null>(null);
  const westWallRef = useRef<THREE.Group | null>(null);
  const eastWallRef = useRef<THREE.Group | null>(null);
  const southWallRef = useRef<THREE.Group | null>(null);

  const bedRef = useRef<THREE.Mesh | null>(null);
  const wardrobeRef = useRef<THREE.Mesh | null>(null);

  const roomW = mm(ROOM_WIDTH_MM);
  const roomD = mm(ROOM_DEPTH_MM);
  const wallH = mm(WALL_HEIGHT_MM);
  const wallT = mm(WALL_THICKNESS_MM);

  // South wall split around a 900 mm door gap on the south-east side.
  const southRightLenMm = DOOR_RIGHT_JAMB_MM + WALL_THICKNESS_MM;
  const southLeftLenMm =
    ROOM_WIDTH_MM + WALL_THICKNESS_MM - DOOR_GAP_MM - DOOR_RIGHT_JAMB_MM;
  const southLeftCenterXMm =
    -(ROOM_WIDTH_MM / 2 + WALL_THICKNESS_MM) + southLeftLenMm / 2;
  const southRightCenterXMm =
    ROOM_WIDTH_MM / 2 + WALL_THICKNESS_MM - southRightLenMm / 2;
  const doorHingeXMm = ROOM_WIDTH_MM / 2 - DOOR_RIGHT_JAMB_MM - DOOR_GAP_MM;

  const bedW = mm(BED_WIDTH_MM);
  const bedD = mm(BED_DEPTH_MM);
  const bedH = mm(BED_HEIGHT_MM);
  const bedRestY = bedH / 2;

  const wardrobeW = mm(WARDROBE_WIDTH_MM);
  const wardrobeD = mm(WARDROBE_DEPTH_MM);
  const wardrobeH = mm(WARDROBE_HEIGHT_MM);
  const wardrobeRestY = wardrobeH / 2;

  useLayoutEffect(() => {
    const wallGroups = [
      northWallRef.current,
      westWallRef.current,
      eastWallRef.current,
      southWallRef.current,
    ].filter((g): g is THREE.Group => g !== null);

    const bed = bedRef.current;
    const wardrobe = wardrobeRef.current;
    if (wallGroups.length !== 4 || !bed || !wardrobe) return;

    const furnitureMeshes = [bed, wardrobe];
    const furnitureRestY = [bedRestY, wardrobeRestY];

    const setCameraAtAngle = (angle: number) => {
      camera.position.set(
        Math.cos(angle) * CAMERA_ORBIT_RADIUS_M,
        CAMERA_ELEVATION_M,
        Math.sin(angle) * CAMERA_ORBIT_RADIUS_M
      );
      camera.lookAt(0, CAMERA_TARGET_Y_M, 0);
    };

    const snapToRest = () => {
      for (const wall of wallGroups) {
        wall.scale.y = 1;
      }
      furnitureMeshes.forEach((mesh, idx) => {
        mesh.position.y = furnitureRestY[idx];
      });
      setCameraAtAngle(INITIAL_ORBIT_ANGLE);
    };

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mediaQuery.matches) {
      snapToRest();
      return;
    }

    let disposed = false;
    const activeAnimations: JSAnimation[] = [];

    const cancelAll = () => {
      disposed = true;
      for (const anim of activeAnimations) {
        anim.cancel();
      }
      activeAnimations.length = 0;
    };

    for (const wall of wallGroups) {
      wall.scale.y = 0;
    }
    const dropOffsetM = mm(FURNITURE_DROP_OFFSET_MM);
    furnitureMeshes.forEach((mesh, idx) => {
      mesh.position.y = furnitureRestY[idx] + dropOffsetM;
    });
    setCameraAtAngle(INITIAL_ORBIT_ANGLE);

    const orbitState = { angle: INITIAL_ORBIT_ANGLE };

    const wallAnim = animate(
      wallGroups.map((wall) => wall.scale),
      {
        y: 1,
        duration: 650,
        delay: stagger(90),
        ease: "outCubic",
        onComplete: () => {
          if (disposed) return;

          const furnitureAnim = animate(
            furnitureMeshes.map((mesh) => mesh.position),
            {
              y: (_target?: Target, index = 0) => furnitureRestY[index],
              delay: stagger(120),
              ease: spring({ bounce: 0.28, duration: 750 }),
              onComplete: () => {
                if (disposed) return;

                const orbitAnim = animate(orbitState, {
                  angle: INITIAL_ORBIT_ANGLE + Math.PI * 2,
                  duration: 48000,
                  ease: "linear",
                  loop: true,
                  onUpdate: () => {
                    if (!disposed) {
                      setCameraAtAngle(orbitState.angle);
                    }
                  },
                });
                activeAnimations.push(orbitAnim);
              },
            }
          );
          activeAnimations.push(furnitureAnim);
        },
      }
    );
    activeAnimations.push(wallAnim);

    const handleMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        cancelAll();
        snapToRest();
      }
    };
    mediaQuery.addEventListener("change", handleMotionChange);

    return () => {
      mediaQuery.removeEventListener("change", handleMotionChange);
      cancelAll();
    };
  }, [bedRestY, camera, wardrobeRestY]);

  return (
    <>
      <color attach="background" args={[SCENE_BG]} />
      <ambientLight intensity={0.8} />
      <hemisphereLight args={["#fafafa", "#1c1c22", 0.65]} />
      <directionalLight position={[5, 9, 6]} intensity={1.65} color="#fff7ed" />
      <directionalLight position={[-5, 6, -4]} intensity={0.65} color="#cbd5e1" />
      <pointLight position={[0, 2.2, 0]} intensity={1.8} distance={8} color="#f5d0a9" />

      {/* Floor plane: 3600 x 4200 mm */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[roomW, roomD]} />
        <meshStandardMaterial color="#18181f" roughness={0.85} metalness={0.08} />
        <Edges color="#3f3f4a" />
      </mesh>

      {/* Subtle architectural floor grid */}
      <gridHelper args={[7.2, 18, "#272730", "#18181f"]} position={[0, 0.002, 0]} />

      {/* North wall (-Z), extruded upward from y = 0 */}
      <group
        ref={northWallRef}
        position={[0, 0, -mm(ROOM_DEPTH_MM / 2 + WALL_THICKNESS_MM / 2)]}
      >
        <mesh position={[0, wallH / 2, 0]}>
          <boxGeometry args={[mm(ROOM_WIDTH_MM + WALL_THICKNESS_MM * 2), wallH, wallT]} />
          <meshStandardMaterial color="#272732" roughness={0.8} />
          <Edges color="#525260" />
        </mesh>
      </group>

      {/* West wall (-X) */}
      <group
        ref={westWallRef}
        position={[-mm(ROOM_WIDTH_MM / 2 + WALL_THICKNESS_MM / 2), 0, 0]}
      >
        <mesh position={[0, wallH / 2, 0]}>
          <boxGeometry args={[wallT, wallH, roomD]} />
          <meshStandardMaterial color="#272732" roughness={0.8} />
          <Edges color="#525260" />
        </mesh>
      </group>

      {/* East wall (+X) */}
      <group
        ref={eastWallRef}
        position={[mm(ROOM_WIDTH_MM / 2 + WALL_THICKNESS_MM / 2), 0, 0]}
      >
        <mesh position={[0, wallH / 2, 0]}>
          <boxGeometry args={[wallT, wallH, roomD]} />
          <meshStandardMaterial color="#272732" roughness={0.8} />
          <Edges color="#525260" />
        </mesh>
      </group>

      {/* South wall (+Z) with 900 mm door gap */}
      <group
        ref={southWallRef}
        position={[0, 0, mm(ROOM_DEPTH_MM / 2 + WALL_THICKNESS_MM / 2)]}
      >
        <mesh position={[mm(southLeftCenterXMm), wallH / 2, 0]}>
          <boxGeometry args={[mm(southLeftLenMm), wallH, wallT]} />
          <meshStandardMaterial color="#272732" roughness={0.8} />
          <Edges color="#525260" />
        </mesh>
        <mesh position={[mm(southRightCenterXMm), wallH / 2, 0]}>
          <boxGeometry args={[mm(southRightLenMm), wallH, wallT]} />
          <meshStandardMaterial color="#272732" roughness={0.8} />
          <Edges color="#525260" />
        </mesh>
      </group>

      {/* 900 mm door swing arc on floor */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[mm(doorHingeXMm), 0.005, mm(ROOM_DEPTH_MM / 2)]}
      >
        <ringGeometry args={[mm(DOOR_GAP_MM - 25), mm(DOOR_GAP_MM), 32, 1, 0, Math.PI / 2]} />
        <meshBasicMaterial color="#e09132" transparent opacity={0.6} />
      </mesh>

      {/* Bed box: 1600 x 2000 mm */}
      <mesh ref={bedRef} position={[mm(-500), bedRestY, mm(-1100)]}>
        <boxGeometry args={[bedW, bedH, bedD]} />
        <meshStandardMaterial color="#322d26" roughness={0.7} />
        <Edges color="#e09132" />
      </mesh>

      {/* Wardrobe box: 600 x 1800 mm */}
      <mesh ref={wardrobeRef} position={[mm(1500), wardrobeRestY, mm(-600)]}>
        <boxGeometry args={[wardrobeW, wardrobeH, wardrobeD]} />
        <meshStandardMaterial color="#2c2c38" roughness={0.7} />
        <Edges color="#a1a1aa" />
      </mesh>

      <OrbitControls
        enabled={false}
        enableZoom={false}
        enablePan={false}
        enableRotate={false}
        target={[0, CAMERA_TARGET_Y_M, 0]}
      />
    </>
  );
}

function RoomSceneCanvas({ className }: RoomSceneProps) {
  return (
    <div
      className={className ?? "relative h-full w-full bg-surface"}
      aria-label="3D bedroom layout preview"
    >
      <Canvas
        dpr={[1, 2]}
        camera={{
          fov: 40,
          near: 0.1,
          far: 50,
          position: [
            Math.cos(INITIAL_ORBIT_ANGLE) * CAMERA_ORBIT_RADIUS_M,
            CAMERA_ELEVATION_M,
            Math.sin(INITIAL_ORBIT_ANGLE) * CAMERA_ORBIT_RADIUS_M,
          ],
        }}
      >
        <BedroomModel />
      </Canvas>
    </div>
  );
}

export const RoomScene = dynamic<RoomSceneProps>(
  () => Promise.resolve(RoomSceneCanvas),
  {
    ssr: false,
    loading: () => (
      <div
        className="h-full w-full bg-surface"
        aria-label="Loading 3D bedroom preview"
      />
    ),
  }
);

export default RoomScene;
