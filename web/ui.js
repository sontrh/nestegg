// Small helpers for building pages. Text always goes in as text, because some of it comes from a chain anyone can write to.
export const $ = (selector, root = document) => root.querySelector(selector);

/** el("p.small", {onclick}, "text", child, ...) */
export function el(name, ...rest) {
  const [tag, ...classes] = name.split(".");
  const node = document.createElement(tag || "div");
  if (classes.length) node.className = classes.join(" ");
  const props = rest[0]?.constructor === Object ? rest.shift() : {};
  for (const [key, value] of Object.entries(props)) {
    if (key === "style") for (const [name, v] of Object.entries(value)) node.style.setProperty(name, v);
    else if (key in node && key !== "list") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...rest.flat(9).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

export const show = (node, ...children) => node.replaceChildren(...children.flat(9).filter(Boolean));
export const short = (address) => `${address.slice(0, 6)}…${address.slice(-4)}`;
export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const busy = (text) => el("p", el("span.wait"), text);
/** An amount in the smallest unit, as people write it. */
export function money(amount, decimals = 18, digits = 2) {
  const unit = 10n ** BigInt(decimals - digits), rounded = BigInt(amount) / unit, base = 10n ** BigInt(digits);
  return `${(rounded / base).toLocaleString("en")}.${String(rounded % base).padStart(digits, "0")}`;
}
export const zec = (amount) => `${(Number(amount) / 1e8).toFixed(Number(amount) < 1e6 ? 6 : 4)} ZEC`;
/** ZEC as a wallet tells it, with as many digits as somebody wants to read. */
export const coins = (some) => String(Number(some.toFixed(some < 0.1 ? 5 : 4)));
export const usdt = (amount) => `${money(amount).replace(/\.00$/, "")} USDT`;
export const percent = (parts) => `${(Number(parts) / 100).toFixed(2).replace(/\.?0+$/, "")}%`;
export function clock(seconds) {
  const minutes = Math.ceil(seconds / 60), d = Math.floor(minutes / 1440), h = Math.floor((minutes % 1440) / 60), m = minutes % 60;
  return (d ? [`${d} d`, h && `${h} h`] : h ? [`${h} h`, m && `${m} min`] : [`${m} min`]).filter(Boolean).join(" ");
}
export const lasted = (ms) => { const seconds = Math.round(ms / 1000), minutes = Math.floor(seconds / 60); return `${minutes ? `${minutes} min ` : ""}${seconds % 60} s`; };
export const date = (seconds) => new Date(seconds * 1000).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });
export const link = (href, text) => el("a", { href, target: "_blank", rel: "noreferrer" }, text);
export const facts = (...pairs) => el("dl.facts", pairs.map((pair) => pair && el("div", el("dt", pair[0]), el("dd", pair[1]))));
export const field = (label, props, hint) => {
  const input = el(props.rows ? "textarea" : props.placeholder?.startsWith("0x") ? "input.code" : "input", { autocomplete: "off", spellcheck: false, ...props });
  return [input, el("label", el("span", label), input, hint && el("small", hint))];
};

let hide;
const quiet = () => { clearTimeout(hide); $("#toast").classList.remove("show"); };
export function toast(message) {
  quiet();
  $("#toast").textContent = message;
  $("#toast").classList.add("show");
  hide = setTimeout(quiet, 9000);
}

/** A button that is busy while its action runs, and says what went wrong. */
export function button(text, action, kind = "button") {
  const node = el(kind, { type: "button", onclick: async () => {
    node.disabled = true;
    quiet();
    try { await action(node); } catch (error) { toast(reason(error)); }
    node.disabled = false;
  } }, text);
  return node;
}

export const copy = (text) => button("Copy", async (node) => {
  await navigator.clipboard.writeText(text);
  node.textContent = "Copied";
  setTimeout(() => { node.textContent = "Copy"; }, 1500);
}, "button.quiet");

/** What the contracts' refusals mean. */
const REASONS = {
  BadPrice: "The price is too low.",
  BadSettings: "These settings make no nest.",
  BadText: "This is not an offer.",
  NotSigned: "1Click has not signed this. With your addresses in it, the signature does not fit.",
  NotYours: "Only the owner of the nest can do that.",
  TooSoon: "The egg is not due. Strangers can hatch once a day, from 5 USDT on.",
  UsedOffer: "This offer was used already.",
  WrongAmount: "The offer is not for what the nest has.",
  WrongTime: "The offer is too old.",
};
export const reason = (error) => {
  const revert = error?.walk?.((e) => e?.data?.errorName)?.data, name = revert?.errorName ?? Object.keys(REASONS).find((key) => error?.message?.includes(key));
  const args = revert?.args ?? error?.args;
  if (name === "BadPrice" && args) return `The price is too low: ${percent(args[0])} of the market, and the nest wants ${percent(args[1])}.`;
  return REASONS[name] ?? error?.shortMessage ?? error?.message ?? String(error);
};
