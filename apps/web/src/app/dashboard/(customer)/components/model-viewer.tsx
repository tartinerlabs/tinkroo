"use client";

import { OrbitControls, Stage } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import type { Mesh } from "@tinkroo/mesh";
import { useEffect, useMemo } from "react";
import { BufferAttribute, BufferGeometry, DoubleSide } from "three";

/**
 * Turnable 3D preview of a model read on this device. Drag to turn it.
 * Load it with next/dynamic and ssr: false.
 */
export default function ModelViewer({
  mesh,
  hex,
  label,
}: {
  mesh: Mesh;
  /** The model's filament colour. */
  hex: string;
  label: string;
}) {
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(mesh.positions), 3),
    );
    g.setIndex(new BufferAttribute(new Uint32Array(mesh.triangles), 1));
    // No normals needed: flatShading lights each triangle on its own.
    return g;
  }, [mesh]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <Canvas
      role="img"
      aria-label={`3D preview of ${label}`}
      dpr={[1, 2]}
      frameloop="demand"
      camera={{ fov: 35, position: [1, 0.8, 1.2] }}
    >
      {/* No environment: it would download lighting from a CDN. */}
      <hemisphereLight args={["#ffffff", "#a8a29e", 2]} />
      <Stage environment={null} adjustCamera={1.3} intensity={1}>
        {/* Model files are Z-up; three.js is Y-up. */}
        <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]}>
          {/* Both sides, so files with flipped triangles still look solid. */}
          <meshStandardMaterial color={hex} flatShading side={DoubleSide} />
        </mesh>
      </Stage>
      {/* No zoom: the wheel should scroll the page, and the model is already fitted. */}
      <OrbitControls makeDefault enablePan={false} enableZoom={false} />
    </Canvas>
  );
}
