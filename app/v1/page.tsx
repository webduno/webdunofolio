import Link from "next/link";
import { V1_CATEGORIES, V1_GAMES, V1_PARTS, V1_REUSE } from "@/lib/v1/catalog";
import styles from "./hub.module.css";

export const metadata = {
  title: "3D Game Study",
};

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
          <p className={styles.muted}>{V1_REUSE}</p>
          <div className={styles.parts}>
            {V1_PARTS.map((part) => (
              <span className={styles.pill} key={part}>
                {part}
              </span>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
