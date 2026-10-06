import type { Metadata } from "next";
import Link from "@/app/_components/StaticLink";
import { SearchPage } from "@/app/_components/search/SearchPage";
import { getSiteStats } from "@/lib/content";

export const metadata: Metadata = { title: "检索" };

/**
 * 检索 — the one index that is not a list.
 *
 * Matching runs in the browser against a file the build writes, so a reader
 * without scripts is pointed at the printed indexes instead of a box that
 * could never answer.
 */
export default function SearchRoute() {
  return (
    <>
      <SearchPage total={getSiteStats().poems} />
      <noscript>
        <p className="mt-6 text-sm leading-7 text-ink-soft">
          检索需在浏览器中启用脚本。也可以从
          <Link href="/first-lines/" className="mx-1 text-cinnabar hover:underline">
            首句索引
          </Link>
          、
          <Link href="/tunes/" className="mx-1 text-cinnabar hover:underline">
            词牌
          </Link>
          或
          <Link href="/poets/" className="mx-1 text-cinnabar hover:underline">
            词人
          </Link>
          查找。
        </p>
      </noscript>
    </>
  );
}
