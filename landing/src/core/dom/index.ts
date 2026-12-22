export function find<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`The page has no ${selector}`);
  return found;
}

export const findAll = <T extends Element = HTMLElement>(
  root: ParentNode,
  selector: string,
): T[] => [...root.querySelectorAll<T>(selector)];

export function section(name: string) {
  return find(document, `[data-section="${name}"]`);
}

export function nightBands() {
  return findAll(document, '[data-ground="night"]');
}

export function isPlain() {
  return document.documentElement.hasAttribute('data-plain');
}

export function markPlain() {
  return document.documentElement.setAttribute('data-plain', '');
}

export function setText(element: Element, text: string) {
  if (element.textContent !== text) element.textContent = text;
}

export function setStyles(element: HTMLElement, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) element.style.setProperty(name, value);
}
