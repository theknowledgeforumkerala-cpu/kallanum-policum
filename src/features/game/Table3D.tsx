import { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, RoundedBox, Text } from '@react-three/drei';
import type { Mesh } from 'three';
import type { FoldState, RoomMember, RoundPaperSlot } from '@/lib/types/game';

interface PaperChitProps {
  index: number;
  total: number;
  foldState: FoldState;
  pickedByName: string | null;
  canPick: boolean;
  onPick: (index: number) => void;
}

function PaperChit({ index, total, foldState, pickedByName, canPick, onPick }: PaperChitProps) {
  const meshRef = useRef<Mesh>(null);
  const angle = (index / Math.max(1, total)) * Math.PI * 2;
  const radius = foldState === 'dropped' ? 1.55 : 0.35;
  const targetX = Math.cos(angle) * radius;
  const targetZ = Math.sin(angle) * radius;

  useFrame(({ clock }) => {
    if (!meshRef.current) return;
    const t = clock.getElapsedTime();
    if (foldState === 'shaken') {
      meshRef.current.position.y = 0.55 + Math.sin(t * 16 + index) * 0.14;
      meshRef.current.rotation.z = Math.sin(t * 14 + index) * 0.25;
    } else if (foldState === 'folded') {
      meshRef.current.position.y = 0.22 + index * 0.03;
      meshRef.current.scale.set(0.75, 1, 0.75);
    } else {
      meshRef.current.position.y = pickedByName ? 0.38 : 0.12;
      meshRef.current.rotation.z = 0;
      meshRef.current.scale.set(1, 1, 1);
    }
  });

  return (
    <group position={[targetX, 0, targetZ]}>
      <mesh
        ref={meshRef}
        onClick={() => {
          if (canPick && !pickedByName) onPick(index);
        }}
        castShadow
      >
        <boxGeometry args={[0.42, 0.04, 0.28]} />
        <meshStandardMaterial
          color={pickedByName ? '#C6922C' : '#F6EFE2'}
          roughness={0.75}
        />
      </mesh>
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
}

interface Table3DProps {
  members: RoomMember[];
  papers: RoundPaperSlot[];
  foldState: FoldState;
  canPick: boolean;
  onPickPaper: (index: number) => void;
}

export function Table3D({ members, papers, foldState, canPick, onPickPaper }: Table3DProps) {
  const nameById = new Map(members.map((m) => [m.id, m.displayName]));
  const displayPapers =
    papers.length > 0
      ? papers
      : Array.from({ length: Math.max(4, members.length) }, (_, i) => ({
          paperIndex: i,
          pickedByMemberId: null,
          pickedAt: null,
        }));

  return (
    <div className="w-full h-[340px] sm:h-[400px] rounded-2xl overflow-hidden border-2 border-[#6E472B]/40 bg-[#2B1B12] shadow-inner">
      <Canvas shadows camera={{ position: [0, 4.2, 4.6], fov: 45 }}>
        <ambientLight intensity={0.7} />
        <directionalLight position={[4, 7, 4]} intensity={1.1} castShadow />

        {/* Nostalgic Wooden Table */}
        <RoundedBox args={[5.4, 0.22, 5.4]} radius={0.15} position={[0, -0.11, 0]} receiveShadow>
          <meshStandardMaterial color="#5C3A21" roughness={0.65} />
        </RoundedBox>
        <RoundedBox args={[5.0, 0.05, 5.0]} radius={0.1} position={[0, 0.01, 0]} receiveShadow>
          <meshStandardMaterial color="#6E472B" roughness={0.55} />
        </RoundedBox>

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
          />
        ))}

        <OrbitControls enablePan={false} minDistance={3.2} maxDistance={7.5} maxPolarAngle={Math.PI / 2.2} />
      </Canvas>
    </div>
  );
}
