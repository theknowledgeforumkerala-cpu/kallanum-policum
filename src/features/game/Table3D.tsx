import { memo, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Text } from '@react-three/drei';
import { BoxGeometry, MeshStandardMaterial, type Mesh } from 'three';
import type { FoldState, RoomMember, RoundPaperSlot } from '@/lib/types/game';

interface PaperChitProps {
  index: number;
  total: number;
  foldState: FoldState;
  pickedByName: string | null;
  canPick: boolean;
  onPick: (index: number) => void;
  geometry: BoxGeometry;
  material: MeshStandardMaterial;
}

const PaperChit = memo(function PaperChit({
  index,
  total,
  foldState,
  pickedByName,
  canPick,
  onPick,
  geometry,
  material,
}: PaperChitProps) {
  const meshRef = useRef<Mesh>(null);
  const angle = (index / Math.max(1, total)) * Math.PI * 2;
  const radius = foldState === 'dropped' ? 1.55 : 0.35;
  const targetX = Math.cos(angle) * radius;
  const targetZ = Math.sin(angle) * radius;

  // Apply static pose immediately when not shaking so frameloop="demand" renders accurately
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || foldState === 'shaken') return;
    if (foldState === 'folded') {
      mesh.position.y = 0.22 + index * 0.03;
      mesh.rotation.z = 0;
      mesh.scale.set(0.75, 1, 0.75);
    } else {
      mesh.position.y = pickedByName ? 0.38 : 0.12;
      mesh.rotation.z = 0;
      mesh.scale.set(1, 1, 1);
    }
  }, [foldState, index, pickedByName]);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh || foldState !== 'shaken') return;
    const t = clock.getElapsedTime();
    mesh.position.y = 0.55 + Math.sin(t * 16 + index) * 0.14;
    mesh.rotation.z = Math.sin(t * 14 + index) * 0.25;
  });

  return (
    <group position={[targetX, 0, targetZ]}>
      <mesh
        ref={meshRef}
        geometry={geometry}
        material={material}
        onClick={() => {
          if (canPick && !pickedByName) onPick(index);
        }}
      />
      {pickedByName && (
        <Text
          position={[0, 0.55, 0]}
          fontSize={0.14}
          color="#2B1B12"
          anchorX="center"
          anchorY="middle"
        >
          {pickedByName}
        </Text>
      )}
    </group>
  );
});

interface Table3DProps {
  members: RoomMember[];
  papers: RoundPaperSlot[];
  foldState: FoldState;
  canPick: boolean;
  onPickPaper: (index: number) => void;
}

export function Table3D({ members, papers, foldState, canPick, onPickPaper }: Table3DProps) {
  const nameById = useMemo(
    () => new Map(members.map((m) => [m.id, m.displayName])),
    [members]
  );

  const displayPapers = useMemo(
    () =>
      papers.length > 0
        ? papers
        : Array.from({ length: Math.max(4, members.length) }, (_, i) => ({
            paperIndex: i,
            pickedByMemberId: null,
            pickedAt: null,
          })),
    [members.length, papers]
  );

  // Reuse low-poly geometries & materials across all chits and dispose on unmount
  const resources = useMemo(() => {
    const chitGeo = new BoxGeometry(0.42, 0.04, 0.28);
    const unpickedMat = new MeshStandardMaterial({ color: '#F6EFE2', roughness: 0.75 });
    const pickedMat = new MeshStandardMaterial({ color: '#C6922C', roughness: 0.7 });
    const tableBaseGeo = new BoxGeometry(5.4, 0.22, 5.4);
    const tableBaseMat = new MeshStandardMaterial({ color: '#5C3A21', roughness: 0.65 });
    const tableTopGeo = new BoxGeometry(5.0, 0.05, 5.0);
    const tableTopMat = new MeshStandardMaterial({ color: '#6E472B', roughness: 0.55 });
    return {
      chitGeo,
      unpickedMat,
      pickedMat,
      tableBaseGeo,
      tableBaseMat,
      tableTopGeo,
      tableTopMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      resources.chitGeo.dispose();
      resources.unpickedMat.dispose();
      resources.pickedMat.dispose();
      resources.tableBaseGeo.dispose();
      resources.tableBaseMat.dispose();
      resources.tableTopGeo.dispose();
      resources.tableTopMat.dispose();
    };
  }, [resources]);

  // Adaptive quality for low-end mobile devices
  const isLowEndDevice =
    typeof navigator !== 'undefined' &&
    ((navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
      ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4);

  return (
    <div className="w-full h-[340px] sm:h-[400px] rounded-2xl overflow-hidden border-2 border-[#6E472B]/40 bg-[#2B1B12] shadow-inner">
      <Canvas
        shadows={false}
        dpr={isLowEndDevice ? [1, 1] : [1, 1.5]}
        frameloop={foldState === 'shaken' ? 'always' : 'demand'}
        gl={{ antialias: !isLowEndDevice, powerPreference: 'high-performance' }}
        camera={{ position: [0, 4.2, 4.6], fov: 45 }}
      >
        <ambientLight intensity={0.75} />
        <directionalLight position={[4, 7, 4]} intensity={1.05} />

        {/* Low-Poly Wooden Table (no real-time shadow maps for mobile performance) */}
        <mesh
          geometry={resources.tableBaseGeo}
          material={resources.tableBaseMat}
          position={[0, -0.11, 0]}
        />
        <mesh
          geometry={resources.tableTopGeo}
          material={resources.tableTopMat}
          position={[0, 0.01, 0]}
        />

        {/* Paper Chits */}
        {displayPapers.map((slot) => (
          <PaperChit
            key={slot.paperIndex}
            index={slot.paperIndex}
            total={displayPapers.length}
            foldState={foldState}
            pickedByName={slot.pickedByMemberId ? (nameById.get(slot.pickedByMemberId) ?? 'Picked') : null}
            canPick={canPick}
            onPick={onPickPaper}
            geometry={resources.chitGeo}
            material={slot.pickedByMemberId ? resources.pickedMat : resources.unpickedMat}
          />
        ))}

        <OrbitControls enablePan={false} minDistance={3.2} maxDistance={7.5} maxPolarAngle={Math.PI / 2.2} />
      </Canvas>
    </div>
  );
}
