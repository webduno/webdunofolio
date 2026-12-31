"use client";

import { useState } from "react";
import type { ItemPart, ItemSpec, PartKind } from "./ItemHallwayActors";
import { normalizeSpec } from "./ItemHallwayActors";
import styles from "./item-hallway.module.css";

const KINDS: PartKind[] = ["box", "cylinder", "sphere", "capsule", "prism", "wedge", "taper"];

const SIZE_LABELS: Record<PartKind, string[]> = {
  box: ["W", "H", "D"],
  cylinder: ["R top", "R bot", "H"],
  sphere: ["R"],
  capsule: ["R", "Len"],
  prism: ["W", "H", "D"],
  wedge: ["W", "H", "D"],
  taper: ["W", "H", "D", "Top×"],
};

function clonePart(part: ItemPart): ItemPart {
  return { ...part, size: [...part.size], pos: [...part.pos] as ItemPart["pos"], rot: [...part.rot] as ItemPart["rot"] };
}

function newPart(kind: PartKind): ItemPart {
  const size =
    kind === "box" || kind === "prism" || kind === "wedge"
      ? [0.5, 0.5, 0.5]
      : kind === "taper"
        ? [0.5, 0.5, 0.5, 0.5]
        : kind === "cylinder"
          ? [0.25, 0.25, 0.5]
          : kind === "sphere"
            ? [0.3]
            : [0.3, 0.4];
  return { kind, color: "#0099ff", size, pos: [0, 0.3, 0], rot: [0, 0, 0], segments: 16 };
}

type Props = {
  spec: ItemSpec;
  onChange: (spec: ItemSpec) => void;
  onSaveAsNew: () => void;
  onDelete: () => void;
  onClose: () => void;
  selectedIndex?: number | null;
  onSelectPart?: (index: number) => void;
};

export function ItemEditor({
  spec,
  onChange,
  onSaveAsNew,
  onDelete,
  onClose,
  selectedIndex,
  onSelectPart,
}: Props) {
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const setPart = (index: number, patch: Partial<ItemPart>) => {
    onChange({ ...spec, parts: spec.parts.map((p, i) => (i === index ? { ...p, ...patch } : p)) });
  };

  const setSize = (index: number, slot: number, value: string) => {
    const part = spec.parts[index];
    const size = [...part.size];
    size[slot] = Math.max(0, Number(value) || 0);
    setPart(index, { size });
  };

  const setVec = (index: number, axis: "pos" | "rot", slot: number, value: string) => {
    const part = spec.parts[index];
    const vec = [...part[axis]] as number[];
    vec[slot] = Number(value) || 0;
    setPart(index, { [axis]: vec } as Partial<ItemPart>);
  };

  const addPart = (kind: PartKind) => {
    onChange({ ...spec, parts: [...spec.parts, newPart(kind)] });
    onSelectPart?.(spec.parts.length);
  };

  const duplicatePart = (index: number) => {
    const copy = clonePart(spec.parts[index]);
    copy.pos = [copy.pos[0] + 0.3, copy.pos[1], copy.pos[2] + 0.3];
    onChange({ ...spec, parts: [...spec.parts.slice(0, index + 1), copy, ...spec.parts.slice(index + 1)] });
    onSelectPart?.(index + 1);
  };

  const removePart = (index: number) => {
    onChange({ ...spec, parts: spec.parts.filter((_, i) => i !== index) });
    onSelectPart?.(Math.max(0, Math.min(index, spec.parts.length - 2)));
  };

  const movePart = (index: number, dir: -1 | 1) => {
    const other = index + dir;
    if (other < 0 || other >= spec.parts.length) return;
    const parts = [...spec.parts];
    [parts[index], parts[other]] = [parts[other], parts[index]];
    onChange({ ...spec, parts });
    onSelectPart?.(other);
  };

  const exportJson = async () => {
    const text = JSON.stringify(spec, null, 2);
    setJsonText(text);
    setJsonError(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const importJson = () => {
    try {
      const parsed = normalizeSpec(JSON.parse(jsonText));
      if (!parsed) {
        setJsonError("Not an item spec — expected { name, parts: [...] }.");
        return;
      }
      setJsonError(null);
      onChange(parsed);
    } catch {
      setJsonError("That is not valid JSON.");
    }
  };

  return (
    <div className={styles.editor}>
      <div className={styles.editorHeader}>
        <span>Editing</span>
        <input
          className={styles.nameInput}
          value={spec.name}
          onChange={(event) => onChange({ ...spec, name: event.target.value })}
          aria-label="Item name"
        />
        <button type="button" className={styles.miniButton} onClick={onClose}>
          Back to hallway
        </button>
      </div>

      <div className={styles.partList}>
        {spec.parts.map((part, index) => (
          <div
            key={index}
            className={`${styles.partCard} ${index === selectedIndex ? styles.partCardSelected : ""}`}
            onClick={() => onSelectPart?.(index)}
          >
            <div className={styles.partRow}>
              <select
                value={part.kind}
                aria-label={`Part ${index + 1} kind`}
                onChange={(event) => {
                  const fresh = newPart(event.target.value as PartKind);
                  setPart(index, { kind: fresh.kind, size: fresh.size });
                }}
              >
                {KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
              </select>
              <input
                type="color"
                value={part.color}
                aria-label={`Part ${index + 1} color`}
                onChange={(event) => setPart(index, { color: event.target.value })}
              />
              <input
                className={styles.hexInput}
                value={part.color}
                aria-label={`Part ${index + 1} hex color`}
                onChange={(event) => {
                  const value = event.target.value;
                  if (/^#[0-9a-fA-F]{6}$/.test(value)) setPart(index, { color: value });
                }}
                onBlur={() => {}}
              />
              <span className={styles.partButtons}>
                <button type="button" className={styles.miniButton} onClick={() => movePart(index, -1)} aria-label="Move part up">
                  ↑
                </button>
                <button type="button" className={styles.miniButton} onClick={() => movePart(index, 1)} aria-label="Move part down">
                  ↓
                </button>
                <button type="button" className={styles.miniButton} onClick={() => duplicatePart(index)}>
                  Copy
                </button>
                <button type="button" className={styles.miniButton} onClick={() => removePart(index)}>
                  Del
                </button>
              </span>
            </div>

            <div className={styles.partRow}>
              {SIZE_LABELS[part.kind].map((label, slot) => (
                <label key={slot} className={styles.field}>
                  {label}
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={part.size[slot] ?? 0}
                    aria-label={`Part ${index + 1} ${label}`}
                    onChange={(event) => setSize(index, slot, event.target.value)}
                  />
                </label>
              ))}
              <label className={styles.field}>
                Segments
                <input
                  type="number"
                  step="1"
                  min="3"
                  max="64"
                  value={part.segments}
                  aria-label={`Part ${index + 1} polygon segments`}
                  onChange={(event) =>
                    setPart(index, { segments: Math.min(64, Math.max(3, Math.round(Number(event.target.value) || 16))) })
                  }
                />
              </label>
              <label className={styles.field}>
                Opacity
                <input
                  type="number"
                  step="0.1"
                  min="0.05"
                  max="1"
                  value={part.opacity ?? 1}
                  aria-label={`Part ${index + 1} opacity`}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (!Number.isFinite(value) || value >= 1) setPart(index, { opacity: undefined });
                    else setPart(index, { opacity: Math.max(0.05, value) });
                  }}
                />
              </label>
            </div>

            <div className={styles.partRow}>
              {(["X", "Y", "Z"] as const).map((axis, slot) => (
                <label key={axis} className={styles.field}>
                  {axis}
                  <input
                    type="number"
                    step="0.1"
                    value={part.pos[slot]}
                    aria-label={`Part ${index + 1} position ${axis}`}
                    onChange={(event) => setVec(index, "pos", slot, event.target.value)}
                  />
                </label>
              ))}
              <span className={styles.axisLabel}>rot°</span>
              {(["X", "Y", "Z"] as const).map((axis, slot) => (
                <label key={axis} className={styles.field}>
                  {axis}
                  <input
                    type="number"
                    step="5"
                    value={part.rot[slot]}
                    aria-label={`Part ${index + 1} rotation ${axis}`}
                    onChange={(event) => setVec(index, "rot", slot, event.target.value)}
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className={styles.addRow}>
        <span>Add part:</span>
        {KINDS.map((kind) => (
          <button key={kind} type="button" className={styles.miniButton} onClick={() => addPart(kind)}>
            + {kind}
          </button>
        ))}
      </div>

      <div className={styles.editorActions}>
        <button type="button" className={styles.actionButton} onClick={onSaveAsNew}>
          Duplicate as new draft
        </button>
        <button type="button" className={styles.dangerButton} onClick={onDelete}>
          Remove draft
        </button>
      </div>

      <div className={styles.jsonBlock}>
        <div className={styles.jsonRow}>
          <button type="button" className={styles.miniButton} onClick={exportJson}>
            Export JSON{copied ? " ✓ copied" : ""}
          </button>
          <button type="button" className={styles.miniButton} onClick={importJson}>
            Import JSON ↓
          </button>
        </div>
        <textarea
          className={styles.jsonArea}
          value={jsonText}
          placeholder='Paste a spec here to load it, or press "Export JSON" and paste the result into chat to make this build permanent.'
          aria-label="Item JSON"
          onChange={(event) => setJsonText(event.target.value)}
        />
        {jsonError ? <div className={styles.jsonError}>{jsonError}</div> : null}
      </div>
    </div>
  );
}
