// The picture that the practice page is played in: a nest on a branch, a house, and a forest in the mist. Places are
// in units of the picture, which is 1000 wide and 573 high.
import { el, wait } from "./ui.js";

const W = 1000, H = 573, NEST = [500, 404];
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const image = (name, x, y, width, extra = {}) => el(`img.${name}`, { src: `art/${name}.webp`, alt: "", draggable: false, style: { left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(width / W) * 100}%`, ...extra } });

export function openScene() {
  const egg = image("egg", 390, 178, 220, { "--size": 0 });
  const root = el(".scene", { role: "img", "aria-label": "A nest on a branch, between a house and a forest in the mist" },
    image("scene", 0, 0, W), image("branch", 0, 290, W), image("nest-back", NEST[0] - 225, NEST[1] - 80, 450), egg, image("nest-front", NEST[0] - 240, NEST[1] - 40, 480));
  const front = root.lastChild;
  const move = async (node, frames, options) => {
    if (still) options = { ...options, duration: 1 };
    await node.animate(frames, { easing: "ease-in-out", fill: "forwards", ...options }).finished;
  };
  const shift = (x, y, scale = 1, turn = 0) => `translate(${(x / W) * root.clientWidth}px, ${(y / W) * root.clientWidth}px) rotate(${turn}deg) scale(${scale})`;
  const fly = async (node, places, options) => {
    await move(node, places.map(({ x, y, scale, turn, opacity = 1 }) => ({ transform: shift(x, y, scale, turn), opacity })), options);
    node.remove();
  };

  return {
    root,
    /** Pay falls into the nest. */
    async pay() {
      const coin = image("coin", 455, -100, 90);
      front.before(coin);
      await fly(coin, [{ x: 0, y: 0, turn: -40 }, { x: 0, y: 470, turn: 30 }], { duration: 800, easing: "cubic-bezier(.5,0,.9,.6)" });
    },
    /** The owner's part goes on to the house. */
    async home() {
      const coin = image("coin", 455, 330, 90);
      root.append(coin);
      await fly(coin, [{ x: 0, y: 0, scale: 0.9 }, { x: -170, y: -190, scale: 0.8, turn: -120 }, { x: -372, y: 0, scale: 0.35, turn: -260, opacity: 0.9 }], { duration: 1100 });
    },
    async grow(size) {
      egg.style.setProperty("--size", size);
      await wait(still ? 0 : 500);
    },
    /** The egg cracks, and what was in it flies off into the mist. */
    async hatch() {
      await move(egg, [0, -5, 5, -7, 7, -4, 0].map((turn) => ({ rotate: `${turn}deg` })), { duration: 900, fill: "none" });
      const size = Number(getComputedStyle(egg).getPropertyValue("--size")), wide = 220 * size, foot = 458, tall = 280 * size;
      const top = image("shell-top", 500 - wide / 2, foot - tall, wide), bottom = image("shell-bottom", 500 - wide / 2, foot - 150 * size, wide), bird = image("bird", 430, 270, 150);
      front.before(bird, bottom, top);
      egg.style.setProperty("--size", 0);
      const opened = fly(top, [{ x: 0, y: 0 }, { x: -60, y: -120, turn: -50 }, { x: -130, y: 130, turn: -120, opacity: 0 }], { duration: 1300 });
      await fly(bird, [{ x: 0, y: 60, scale: 0.3 }, { x: 10, y: -90, scale: 0.9, turn: -14 }, { x: 170, y: -160, scale: 1, turn: 4 }, { x: 330, y: -30, scale: 0.6, turn: 10 }, { x: 400, y: 30, scale: 0.36, turn: 8, opacity: 0 }], { duration: 2600, easing: "ease-in-out" });
      await opened;
      await move(bottom, [{ opacity: 1 }, { opacity: 0 }], { duration: 400 });
      bottom.remove();
    },
    fox() {
      const fox = image("fox", 650, 322, 210, { transform: "translateY(110%)" }), bush = image("bush", 610, 452, 300);
      root.append(fox, bush);
      const peek = async (frames, duration) => move(fox, frames, { duration });
      peek([{ transform: "translateY(110%)" }, { transform: "translateY(6%)" }], 900);
      return {
        /** It reaches for the nest, and is turned away. */
        reach: () => peek([{ transform: "translateY(6%)" }, { transform: `${shift(-70, -10)} rotate(-8deg)` }], 500),
        away: () => peek([{ transform: `${shift(-70, -10)} rotate(-8deg)` }, { transform: "translateY(60%)" }, { transform: "translateY(6%)" }], 900),
        async leave() { await peek([{ transform: "translateY(6%)" }, { transform: "translateY(120%)" }], 600); fox.remove(); bush.remove(); },
      };
    },
  };
}
