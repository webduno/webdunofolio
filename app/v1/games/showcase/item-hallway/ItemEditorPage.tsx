"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useRouter, useSearchParams } from "next/navigation";
import { Vector3, type Group } from "three";
import {
  EXHIBITS,
  HALL_GROUPS,
  defaultSpecFor,
  draftExhibitFrom,
  exhibitsForGroup,
  SpecModel,
  type Exhibit,
  type GizmoMode,
  type ItemPart,
  type ItemSpec,
} from "./ItemHallwayActors";
import { ItemEditor } from "./ItemEditor";
import styles from "./item-hallway.module.css";

type OrbitState = {
  yaw: number;
  pitch: number;
  distance: number;
  target: Vector3;
  // Pointer that started the current camera gesture, plus whether it is an
  // orbit (left/normal drag) or a pan (right/Shift drag). The pinch pointer
  // is tracked separately so two fingers can zoom instead of orbit/pan.
  pointerId: number | null;
  pinchPointerId: number | null;
  mode: "idle" | "orbit" | "pan" | "pinch";
  lastX: number;
  lastY: number;
  pinchDistance: number | null;
};

const DEFAULT_TARGET = new Vector3(0, 0.85, 0);
const MIN_TARGET_Y = -0.35;
const MAX_TARGET_Y = 3;
const MIN_DISTANCE = 1.4;
const MAX_DISTANCE = 16;
const DEFAULT_DISTANCE = 7.2;

function clampDistance(distance: number) {
  return Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, distance));
}

function clampTargetY(y: number) {
  return Math.min(MAX_TARGET_Y, Math.max(MIN_TARGET_Y, y));
}

function resetOrbit(orbit: OrbitState) {
  orbit.yaw = 0.6;
  orbit.pitch = 0.22;
  orbit.distance = DEFAULT_DISTANCE;
  orbit.target.copy(DEFAULT_TARGET);
}

// Moves the camera around the editable target. Dragging orbits the camera,
// right/Shift-dragging pans (including up/down), and wheel/pinch changes
// distance. The pedestal/model stay upright.
function PreviewCamera({ orbitRef }: { orbitRef: RefObject<OrbitState> }) {
  const camera = useThree((state) => state.camera);

  useFrame(() => {
    const orbit = orbitRef.current;
    if (!orbit) return;
    const horizontal = Math.cos(orbit.pitch) * orbit.distance;
    camera.position.set(
      orbit.target.x + Math.sin(orbit.yaw) * horizontal,
      orbit.target.y + Math.sin(orbit.pitch) * orbit.distance,
      orbit.target.z + Math.cos(orbit.yaw) * horizontal,
    );
    camera.lookAt(orbit.target);
  });

  return null;
}

// Inner turntable: rendered INSIDE the Canvas so useFrame has R3F context.
// The orbit state lives in the outer component's ref (drag handlers mutate
// it; this component just reads it each frame).
function Turntable({
  orbitRef,
  spinning,
  children,
}: {
  orbitRef: RefObject<OrbitState>;
  spinning: boolean;
  children: ReactNode;
}) {
  const turntable = useRef<Group>(null);

  useFrame((_, delta) => {
    const group = turntable.current;
    const orbit = orbitRef.current;
    if (!group || !orbit) return;
    if (orbit.mode === "idle" && spinning) orbit.yaw += delta * 0.6;
    // Fixed facing: only the camera orbits (PreviewCamera). Rotating the
    // model by the same yaw would cancel the orbit and keep it facing us.
    group.rotation.set(0, 0, 0);
  });

  return (
    <group ref={turntable} position={[0, 0.35, 0]}>
      <group position={[0, -0.35, 0]} scale={1.15}>
        {children}
      </group>
    </group>
  );
}

// The item preview: drag horizontally/vertically to orbit around it,
// optional slow auto-rotate. No fisheye here — proportions must read true
// while editing. The stage owns the canvas; the panel is plain DOM beside it.
function PreviewStage({
  exhibitId,
  spec,
  spinning,
  selectedIndex,
  gizmoMode,
  onSelectPart,
  onTransformPart,
  onGizmoDragChange,
}: {
  exhibitId: string;
  spec: ItemSpec;
  spinning: boolean;
  selectedIndex: number | null;
  gizmoMode: GizmoMode;
  onSelectPart: (index: number) => void;
  onTransformPart: (index: number, patch: Partial<Pick<ItemPart, "pos" | "rot" | "size">>) => void;
  onGizmoDragChange: (dragging: boolean) => void;
}) {
  const orbit = useRef<OrbitState>({
    yaw: 0.6,
    pitch: 0.22,
    distance: DEFAULT_DISTANCE,
    target: DEFAULT_TARGET.clone(),
    pointerId: null,
    pinchPointerId: null,
    mode: "idle",
    lastX: 0,
    lastY: 0,
    pinchDistance: null,
  });
  const stageRef = useRef<HTMLDivElement>(null);
  const gizmoDragging = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const [, setZoomTick] = useState(0);

  // Refit the camera only when switching to a different item, so a small
  // prop and a tall character each start framed. Part selection, gizmo
  // moves, and edits all create a new spec object for the SAME item and
  // must never reset the user's orbit/pan/zoom.
  const fittedExhibitId = useRef<string | null>(null);
  useEffect(() => {
    if (fittedExhibitId.current === exhibitId) return;
    fittedExhibitId.current = exhibitId;
    resetOrbit(orbit.current);
    pointers.current.clear();
    setZoomTick((tick) => tick + 1);
  }, [exhibitId]);

  // Gizmo drags must not orbit the view. The gizmo's pointer handlers run on
  // the canvas DOM element before React's onPointerDown fires, so by the
  // time we see the press this flag is already set and we skip starting an
  // orbit drag. It is cleared on pointer-up/cancel (and when the gizmo
  // itself reports mouseUp). Auto-rotate also pauses while gizmo-dragging.
  const handleGizmoDragChange = (dragging: boolean) => {
    gizmoDragging.current = dragging;
    if (dragging) {
      orbit.current.mode = "idle";
      orbit.current.pointerId = null;
      orbit.current.pinchPointerId = null;
      orbit.current.pinchDistance = null;
    }
    onGizmoDragChange(dragging);
  };

  const updateZoom = (next: number) => {
    orbit.current.distance = clampDistance(next);
    setZoomTick((tick) => tick + 1);
  };

  const resetCamera = () => {
    resetOrbit(orbit.current);
    pointers.current.clear();
    setZoomTick((tick) => tick + 1);
  };

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (gizmoDragging.current) return;
      const wheelScale = event.deltaMode === 1 ? 35 : 1;
      updateZoom(orbit.current.distance * Math.exp(event.deltaY * wheelScale * 0.0012));
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, []);

  const zoomPercent = Math.round((DEFAULT_DISTANCE / orbit.current.distance) * 100);

  return (
    <div ref={stageRef} className={styles.stagePreview}>
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ fov: 45, position: [0, 2.5, 7.2], near: 0.1, far: 100 }}
      gl={{ preserveDrawingBuffer: true }}
      onPointerDown={(event) => {
        // A gizmo grab already claimed this press — don't start a camera drag.
        if (gizmoDragging.current) return;
        const state = orbit.current;
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        try {
          (event.target as HTMLElement).setPointerCapture(event.pointerId);
        } catch {
          // Synthetic/CDP pointer events may not be capturable.
        }

        if (pointers.current.size === 2) {
          // Second finger: switch from orbit/pan to pinch zoom.
          const [first, second] = [...pointers.current.values()];
          state.mode = "pinch";
          state.pinchPointerId = event.pointerId;
          state.pinchDistance = Math.hypot(first.x - second.x, first.y - second.y);
          return;
        }

        state.pointerId = event.pointerId;
        state.mode = event.button === 2 || event.shiftKey ? "pan" : "orbit";
        state.lastX = event.clientX;
        state.lastY = event.clientY;
      }}
      onPointerMove={(event) => {
        const state = orbit.current;
        if (!pointers.current.has(event.pointerId)) return;
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (gizmoDragging.current || state.mode === "idle") return;

        if (state.mode === "pinch") {
          if (pointers.current.size !== 2) return;
          const [first, second] = [...pointers.current.values()];
          const next = Math.hypot(first.x - second.x, first.y - second.y);
          if (state.pinchDistance && next > 0) {
            updateZoom(state.distance * (state.pinchDistance / next));
          }
          state.pinchDistance = next;
          return;
        }

        if (state.pointerId !== event.pointerId) return;
        const dx = event.clientX - state.lastX;
        const dy = event.clientY - state.lastY;
        state.lastX = event.clientX;
        state.lastY = event.clientY;

        if (state.mode === "pan") {
          const right = new Vector3(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
          const scale = state.distance * 0.0016;
          state.target.addScaledVector(right, -dx * scale);
          state.target.y = clampTargetY(state.target.y + dy * scale);
          return;
        }

        state.yaw -= dx * 0.008;
        state.pitch = Math.min(1.35, Math.max(-0.65, state.pitch + dy * 0.006));
      }}
      onPointerUp={(event) => {
        pointers.current.delete(event.pointerId);
        const state = orbit.current;
        if (state.mode === "pinch" && pointers.current.size < 2) {
          state.mode = "idle";
          state.pointerId = null;
          state.pinchPointerId = null;
          state.pinchDistance = null;
        } else if (state.pointerId === event.pointerId) {
          state.mode = "idle";
          state.pointerId = null;
        }
        gizmoDragging.current = false;
      }}
      onPointerCancel={(event) => {
        pointers.current.delete(event.pointerId);
        const state = orbit.current;
        state.mode = "idle";
        state.pointerId = null;
        state.pinchPointerId = null;
        state.pinchDistance = null;
        gizmoDragging.current = false;
      }}
      onContextMenu={(event) => event.preventDefault()}
      style={{ touchAction: "none", cursor: "grab" }}
    >
      <PreviewCamera orbitRef={orbit} />
      <hemisphereLight args={["#ffffff", "#666666", 1.2]} />
      <directionalLight position={[4, 6, 3]} intensity={2} castShadow />
      <Turntable orbitRef={orbit} spinning={spinning && !gizmoDragging.current}>
        <SpecModel
          spec={spec}
          selectedIndex={selectedIndex}
          onSelect={onSelectPart}
          onTransform={onTransformPart}
          onGizmoDragChange={handleGizmoDragChange}
          gizmoMode={gizmoMode}
        />
      </Turntable>
      {/* pedestal the preview item stands on */}
      <mesh position={[0, -0.28, 0]} receiveShadow>
        <boxGeometry args={[1.9, 0.12, 1.9]} />
        <meshStandardMaterial color="#9aa3ad" />
      </mesh>
      <mesh position={[0, -0.2, 0]}>
        <boxGeometry args={[2.05, 0.05, 2.05]} />
        <meshStandardMaterial color="#e8d2b0" />
      </mesh>
    </Canvas>
      <div className={styles.cameraControls}>
        <button
          type="button"
          className={styles.miniButton}
          aria-label="Zoom out"
          onClick={() => updateZoom(orbit.current.distance * 1.25)}
        >
          −
        </button>
        <span aria-live="polite">{zoomPercent}%</span>
        <button
          type="button"
          className={styles.miniButton}
          aria-label="Zoom in"
          onClick={() => updateZoom(orbit.current.distance / 1.25)}
        >
          +
        </button>
        <button type="button" className={styles.miniButton} onClick={resetCamera}>
          Reset view
        </button>
      </div>
    </div>
  );
}

export function ItemEditorPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedExhibit = searchParams.get("exhibit");
  const requestedHall = searchParams.get("hall");

  // Session-only drafts: nothing is written to storage. Leaving the page
  // discards everything — Export JSON (which copies to the clipboard) is
  // the only way a build becomes permanent, once it lands in code.
  const [drafts, setDrafts] = useState<Record<string, ItemSpec>>({});
  const [customs, setCustoms] = useState<Exhibit[]>([]);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(requestedExhibit);
  const [hallFilter, setHallFilter] = useState<string>(requestedHall ?? "all");
  const [spinning, setSpinning] = useState(false);
  const [selectedPart, setSelectedPart] = useState<number | null>(0);
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>("translate");
  const [gizmoDragging, setGizmoDragging] = useState(false);

  const allExhibits: Exhibit[] = [
    ...EXHIBITS.filter((e) => !deletedIds.includes(e.id)),
    ...customs,
  ];

  // Selection is derived during render (no effect sync): the picker's
  // choice wins, then the ?exhibit= id from the hallway, then the Shared
  // Parts capsule, then the first item. Derived this way a deletion of
  // the current item just falls through to the next fallback.
  const candidate = selectedId ? allExhibits.find((e) => e.id === selectedId) : undefined;
  const requested = requestedExhibit
    ? allExhibits.find((e) => e.id === requestedExhibit)
    : undefined;
  const selected =
    candidate ?? requested ?? allExhibits.find((e) => e.id === "capsule-body") ?? allExhibits[0] ?? null;

  const currentSpec: ItemSpec | null = selected
    ? (drafts[selected.id] ?? defaultSpecFor(selected))
    : null;

  const activePart =
    currentSpec && selectedPart !== null && selectedPart < currentSpec.parts.length ? selectedPart : null;

  const transformPart = (
    index: number,
    patch: Partial<Pick<ItemPart, "pos" | "rot" | "size">>
  ) => {
    if (!currentSpec) return;
    const parts = currentSpec.parts.map((p, i) => (i === index ? { ...p, ...patch } : p));
    applySpec({ ...currentSpec, parts });
  };

  const applySpec = (spec: ItemSpec) => {
    if (!selected) return;
    setDrafts((prev) => ({ ...prev, [selected.id]: spec }));
    // Keep a "save as new" draft's exhibit in sync with its edits.
    setCustoms((prev) =>
      prev.map((e) => (e.id === selected.id ? { ...e, name: spec.name, spec } : e))
    );
  };

  const saveAsNew = () => {
    if (!selected || !currentSpec) return;
    const stem = selected.id.replace(/-\d+$/, "");
    let n = 2;
    while (allExhibits.some((e) => e.id === `${stem}-${n}`)) n += 1;
    const id = `${stem}-${n}`;
    const spec = { ...structuredClone(currentSpec), name: currentSpec.name || selected.name };
    const draft = draftExhibitFrom(selected, spec, id);
    setCustoms((prev) => [...prev, draft]);
    setDrafts((prev) => ({ ...prev, [id]: spec }));
    setSelectedId(id);
  };

  const deleteSelected = () => {
    if (!selected) return;
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[selected.id];
      return next;
    });
    const isCustom = customs.some((e) => e.id === selected.id);
    if (isCustom) {
      setCustoms((prev) => prev.filter((e) => e.id !== selected.id));
    } else {
      setDeletedIds((prev) => [...prev, selected.id]);
    }
    setSelectedId(null);
  };

  const backToHall = () => {
    const hall = selected?.source.split("/")[0];
    const hallId = HALL_GROUPS.find((g) => g.folder === hall)?.id;
    router.push(hallId ? `/v1/games/showcase/item-hallway/${hallId}` : "/v1/games/showcase/item-hallway");
  };

  const visibleByHall = HALL_GROUPS.map((group) => ({
    group,
    items: [
      ...exhibitsForGroup(group.id).filter(
        (e) => !deletedIds.includes(e.id) && (hallFilter === "all" || hallFilter === group.id)
      ),
      ...customs.filter(
        (e) =>
          e.source.split("/")[0] === group.folder && (hallFilter === "all" || hallFilter === group.id)
      ),
    ],
  })).filter((entry) => entry.items.length > 0);

  return (
    <div className={styles.editorPage}>
      <div className={styles.stagePane}>
        <div className={styles.stageToolbar}>
          <button type="button" className={styles.miniButton} onClick={backToHall}>
            ← Back to hallway
          </button>
          <label className={styles.spinToggle}>
            <input type="checkbox" checked={spinning} onChange={(e) => setSpinning(e.target.checked)} />
            Auto-rotate
          </label>
          <span className={styles.gizmoModes} role="group" aria-label="Gizmo mode">
            <button
              type="button"
              className={`${styles.miniButton} ${gizmoMode === "translate" ? styles.gizmoModeActive : ""}`}
              onClick={() => setGizmoMode("translate")}
              aria-pressed={gizmoMode === "translate"}
            >
              Move
            </button>
            <button
              type="button"
              className={`${styles.miniButton} ${gizmoMode === "rotate" ? styles.gizmoModeActive : ""}`}
              onClick={() => setGizmoMode("rotate")}
              aria-pressed={gizmoMode === "rotate"}
            >
              Rotate
            </button>
            <button
              type="button"
              className={`${styles.miniButton} ${gizmoMode === "scale" ? styles.gizmoModeActive : ""}`}
              onClick={() => setGizmoMode("scale")}
              aria-pressed={gizmoMode === "scale"}
            >
              Scale
            </button>
          </span>
          <span className={styles.stageHint}>
            Drag arrows to {gizmoMode} the selected part · drag to orbit · right-drag/Shift-drag to pan · scroll/pinch to zoom
          </span>
        </div>
        {currentSpec ? (
          <div className={styles.stageCanvas}>
            <PreviewStage
              exhibitId={selected.id}
              spec={currentSpec}
              spinning={spinning && !gizmoDragging}
              selectedIndex={activePart}
              gizmoMode={gizmoMode}
              onSelectPart={setSelectedPart}
              onTransformPart={transformPart}
              onGizmoDragChange={setGizmoDragging}
            />
          </div>
        ) : (
          <div className={styles.stageEmpty}>Pick an item on the right to preview it.</div>
        )}
      </div>

      <aside className={styles.panelPane}>
        <div className={styles.picker}>
          <label className={styles.field}>
            Hall
            <select value={hallFilter} onChange={(e) => setHallFilter(e.target.value)} aria-label="Filter by hall">
              <option value="all">All halls</option>
              {HALL_GROUPS.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.title}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            Item
            <select
              value={selected?.id ?? ""}
              onChange={(e) => setSelectedId(e.target.value || null)}
              aria-label="Choose item to edit"
            >
              <option value="">— choose —</option>
            {selected && !visibleByHall.some(({ items }) => items.some((e) => e.id === selected.id)) ? (
              <option key={selected.id} value={selected.id}>
                {selected.name} · {selected.origin}
              </option>
            ) : null}
              {visibleByHall.map(({ group, items }) => (
                <optgroup key={group.id} label={group.title}>
                  {items.map((exhibit) => (
                    <option key={exhibit.id} value={exhibit.id}>
                      {exhibit.name} · {exhibit.origin}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </div>

        {selected && currentSpec ? (
          <>
            <div className={styles.itemMeta}>
              <span>
                <strong>{selected.name}</strong> — {selected.origin}
              </span>
              <span className={styles.metaSource}>{selected.source}</span>
            </div>
            <ItemEditor
              spec={currentSpec}
              onChange={applySpec}
              onSaveAsNew={saveAsNew}
              onDelete={deleteSelected}
              onClose={backToHall}
              selectedIndex={activePart}
              onSelectPart={setSelectedPart}
            />
            <div className={styles.sessionNote}>
              Nothing here is saved — edits live on this page only. Press <strong>Export JSON</strong>{" "}
              below and paste the result into chat to make the build permanent in code.
            </div>
          </>
        ) : (
          <div className={styles.panelEmpty}>Choose an item above — its parts list opens here.</div>
        )}
      </aside>
    </div>
  );
}
