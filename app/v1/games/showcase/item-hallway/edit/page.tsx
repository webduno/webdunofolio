import { Suspense } from "react";
import Link from "next/link";
import { ItemEditorPage } from "../ItemEditorPage";

export const metadata = {
  title: "Item Hallway — Edit Item",
};

// Plain page (no MiniGameStage): the editor owns its own preview Canvas,
// so the play-shell's full-viewport canvas must not wrap it.
export default function ItemHallwayEditPage() {
  return (
    <>
      <Link className="back-link" href="/v1">
        Hub
      </Link>
      <Suspense fallback={null}>
        <ItemEditorPage />
      </Suspense>
    </>
  );
}
