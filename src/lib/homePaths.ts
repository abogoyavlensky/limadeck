import { tildify } from "./format";
import { useApp } from "./store";
import type { Fields } from "./types";

const eachMount = (f: Fields, path: (p: string) => string): Fields => ({ ...f, mounts: f.mounts.map((m) => ({ ...m, location: path(m.location) })) });

/** The forms hold paths with `~`, as typed or shortened when loaded and
    picked (not while typing: `/Users/me` may become `/Users/meow`). Lima gets
    them expanded. */
export function useHomePaths() {
  const home = useApp((s) => s.info?.home ?? "");
  const show = (p: string) => tildify(p, home);
  const store = (p: string) => (home && (p === "~" || p.startsWith("~/")) ? home + p.slice(1) : p);
  return { show, showAll: (f: Fields) => eachMount(f, show), storeAll: (f: Fields) => eachMount(f, store) };
}
