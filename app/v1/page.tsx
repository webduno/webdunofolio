import Link from "next/link";
import {
  V1_CATEGORIES,
  V1_GAME_TYPES,
  V1_GAMES,
  V1_REUSE,
  V1_SHARED_PARTS,
} from "@/lib/v1/catalog";
import { GameIdeaForm } from "./GameIdeaForm";
import styles from "./hub.module.css";

export const metadata = {
  title: "3D Game Study",
};

const PART_GROUPS = [
  {
    id: "stage",
    title: "Stage",
    summary: "Shared setup that every new game can start from.",
  },
  {
    id: "player",
    title: "Player",
    summary: "Controls and stats: how the player acts, and what the game remembers.",
  },
  {
    id: "goal",
    title: "Goal",
    summary: "Short goals score a hit, word, or dodge. Long goals chain those into a run.",
  },
  {
    id: "world",
    title: "World",
    summary: "The model, camera, and NPCs or hazards that the player moves through.",
  },
] as const;

export default function V1HubPage() {
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link className={styles.brand} href="/v1">
          3D Game Study
        </Link>
        <nav className={styles.nav}>
          <Link href="/">Portfolio</Link>
        </nav>
      </header>

      <main className={styles.main}>
        <section className={styles.hero}>
          <p className={styles.eyebrow}>v1 gamification study</p>
          <h1>Games built from shared parts</h1>
          <p className={styles.lead}>
            Start with small 3D minigames, then grow toward more complex examples. Each game reuses
            math, helpers, and parts so later bots can assemble new games from the same pieces.
          </p>
        </section>

        {V1_CATEGORIES.map((category) => {
          const games = V1_GAMES.filter((game) => game.category === category.id);
          return (
            <section className={styles.category} key={category.id}>
              <h2>{category.title}</h2>
              <p className={styles.muted}>{category.summary}</p>
              {games.length ? (
                <div className={styles.grid}>
                  {games.map((game) => (
                    <Link className={styles.card} href={game.href} key={game.id}>
                      <h3>{game.title}</h3>
                      <p className={styles.muted}>{game.stack}</p>
                      <p className={styles.muted}>{game.parts.join(", ")}</p>
                      <span className={styles.tag}>{game.status}</span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className={styles.muted}>
                  No games in this category yet. New games should reuse the shared parts.
                </p>
              )}
            </section>
          );
        })}

        <section className={styles.partsBlock}>
          <h2>Shared parts</h2>
          <p className={styles.lead}>
            These pieces already exist. A new game can reuse the stage, player controls, score
            goals, and world cameras below instead of starting from an empty scene.
          </p>
          <p className={styles.muted}>{V1_REUSE}</p>

          <div className={styles.typeGrid}>
            {V1_GAME_TYPES.map((type) => (
              <article className={styles.typeCard} key={type.id}>
                <p className={styles.eyebrow}>{type.formula}</p>
                <h3>{type.title}</h3>
                <p className={styles.muted}>{type.summary}</p>
              </article>
            ))}
          </div>

          {PART_GROUPS.map((group) => {
            const parts = V1_SHARED_PARTS.filter((part) => part.group === group.id);
            return (
              <section className={styles.partGroup} key={group.id}>
                <h3>{group.title}</h3>
                <p className={styles.muted}>{group.summary}</p>
                <div className={styles.partGrid}>
                  {parts.map((part) => (
                    <article className={styles.partCard} key={part.id}>
                      <h4>{part.title}</h4>
                      <p className={styles.pill}>{part.id}</p>
                      <p>{part.summary}</p>
                      <p className={styles.muted}>{part.canBuild}</p>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </section>

        <GameIdeaForm />
      </main>
    </div>
  );
}
