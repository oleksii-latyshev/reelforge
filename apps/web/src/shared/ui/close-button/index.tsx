type Props = {
  label: string;
  onClick: () => void;
};

export function CloseButton({ label, onClick }: Props) {
  return (
    <button
      type="button"
      className="bg-fill text-label text-title focus-visible:outline-action/50 size-9 cursor-pointer rounded-full border-0 font-sans leading-none tracking-normal focus-visible:outline-3"
      aria-label={label}
      onClick={onClick}
    >
      ×
    </button>
  );
}
