import type { DomRefs } from "../ui/domRefs";
import { resolveDomRefs } from "../ui/domRefs";

export function setupDom(): DomRefs {
  return resolveDomRefs();
}
