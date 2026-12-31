// UNIQUE_MARKER_12345
import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";

import { currentLearner, localDateIn } from "../../lib/auth/session.ts";
import { listLearnerCourses } from "../../lib/services/learner-courses.ts";
import { homeTiles } from "../../lib/content/home-tiles.ts";
import { isDemoInstance } from "../../lib/config/instance.ts";
import { learnerHeaderProps } from "../../lib/auth/header-props.ts";
import { AppHeader } from "../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../components/learner/BottomNav.tsx";

/**
 * Home: the course picker.
 *
 * The demo instance shows the four fixed use-case tiles
 * (lib/content/usecase-catalogue.ts). Production instead lists the courses the
 * learner is enrolled on. Both render the same tile design, built by
 * lib/content/home-tiles.ts.
 */
export default async function HomePage() {
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const today = localDateIn(learner.timezone);
  const courses = await listLearnerCourses(learner.learnerId, today);
  const tiles = homeTiles(isDemoInstance(), courses);

  // The greeting carries the learner's name, so the header keeps only the date.
  const headerProps = { ...learnerHeaderProps(learner, null), greeting: "" };

  return (
    <>
      <AppHeader {...headerProps} />
      <main className="shell">
        <h1 style={{ fontSize: 30, lineHeight: 1.18, marginBottom: 8 }}>
          Welcome, {courses?.firstName ?? "there"}
        </h1>
        <p className="lede" style={{ marginBottom: 20 }}>
          These are the courses assigned to you. Tap a course to begin.
        </p>

        {tiles.length === 0 ? (
          <section className="card card-flat">
            <h2>No courses yet</h2>
            <p className="muted">
              Your courses will appear here once your manager assigns them.
            </p>
          </section>
        ) : (
          <section className="course-picker" aria-label="Your courses">
            {tiles.map((tile) => {
              // With artwork, the image sits on its own layer behind a darkening
              // filter (see .course-tile.has-art in globals.css) so the white
              // badge, title and progress bar stay readable on every picture.
              // Without artwork the darkened hue gradient carries the tile.
              const tileStyle = (
                tile.art
                  ? {
                      "--tile-hue": String(tile.hue),
                      "--tile-art": `url(${tile.art})`,
                    }
                  : {
                      "--tile-hue": String(tile.hue),
                      background: `linear-gradient(160deg, hsl(${tile.hue} 58% 26%), hsl(${tile.hue} 52% 32%))`,
                    }
              ) as unknown as CSSProperties;
              const tileClass = tile.art ? "course-tile has-art" : "course-tile";

              if (tile.href) {
                return (
                  <Link
                    key={tile.key}
                    href={tile.href}
                    className={tileClass}
                    style={tileStyle}
                    aria-label={`${tile.name}, ${tile.badge}, ${tile.progress}% complete`}
                  >
                    <span className="course-tile-path">{tile.badge}</span>
                    <span className="course-tile-name">{tile.name}</span>
                    {tile.resume ? (
                      <span className="course-tile-resume">{tile.resume}</span>
                    ) : null}
                    <span className="course-tile-progress" aria-hidden="true">
                      <span className="course-tile-bar">
                        <span
                          className="course-tile-bar-fill"
                          style={{ width: `${tile.progress}%` }}
                        />
                      </span>
                      <span className="course-tile-pct">{tile.progress}%</span>
                    </span>
                  </Link>
                );
              }

              // Demo tiles that are not built yet: visible and colourful, but
              // not linked.
              return (
                <div
                  key={tile.key}
                  className={tileClass}
                  style={{ ...tileStyle, pointerEvents: "none" }}
                  aria-label={`${tile.name}, ${tile.badge}`}
                >
                  <span className="course-tile-path">{tile.badge}</span>
                  <span className="course-tile-name">{tile.name}</span>
                </div>
              );
            })}
          </section>
        )}
      </main>
      <BottomNav current="home" />
    </>
  );
}
