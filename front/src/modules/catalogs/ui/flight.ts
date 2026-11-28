import gsap from "gsap"
import { coverRect, type ReaderMode } from "../domain/layout"

const SELECTOR = "[data-catalog-flight]"

/**
 * The cover leaves the shelf and flies to where the reader will show it, over a curtain, and only then does the page
 * change. The reader calls `landFlight` once it has drawn the cover, and the curtain and the copy fade away together,
 * so from the shelf to the open book nothing jumps.
 */
export function takeOff(cover: HTMLElement, ratio: number, mode: ReaderMode, go: () => void) {
  const from = cover.getBoundingClientRect()
  const to = coverRect({ width: window.innerWidth, height: window.innerHeight }, ratio, mode)

  const curtain = document.createElement("div")
  curtain.dataset.catalogFlight = "curtain"
  curtain.className = "catalog-flight-curtain"
  const copy = cover.cloneNode(true) as HTMLElement
  copy.dataset.catalogFlight = "cover"
  copy.removeAttribute("style")
  copy.className = "catalog-flight-cover"
  Object.assign(copy.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` })
  document.body.append(curtain, copy)
  cover.style.visibility = "hidden"

  const timeline = gsap.timeline({ onComplete: go })
  timeline.to(curtain, { opacity: 1, duration: 0.45, ease: "power2.out" }, 0)
  timeline.to(copy, { left: to.left, top: to.top, width: to.width, height: to.height, duration: 0.8, ease: "expo.inOut" }, 0.05)
  // if the page never comes, do not leave the visitor under a curtain
  window.setTimeout(landFlight, 6000)
}

/** The reader has drawn the cover: remove the curtain and the flying copy. Safe to call when there is no flight. */
export function landFlight() {
  const nodes = document.querySelectorAll(SELECTOR)
  if (!nodes.length) return
  gsap.to(nodes, { opacity: 0, duration: 0.35, ease: "power1.out", onComplete: () => nodes.forEach((node) => node.remove()) })
}
