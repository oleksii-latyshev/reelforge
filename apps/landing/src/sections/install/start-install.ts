import { find, setText } from '@/core/dom';

export function startInstall(root: HTMLElement) {
  const copy = find(root, '#copy');
  const commands = find(root, '#commands');
  copy.addEventListener('click', () => {
    navigator.clipboard.writeText(commands.textContent ?? '').then(
      () => setText(copy, 'Copied'),
      () => setText(copy, 'Select the text to copy it'),
    );
  });
}
