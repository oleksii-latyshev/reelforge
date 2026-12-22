import { Context, Data, Effect, Layer } from 'effect';

export class ClipboardRefused extends Data.TaggedError('ClipboardRefused')<{
  readonly cause: unknown;
}> {}

type FileContent = { readonly name: string; readonly text: string; readonly type: string };

type BrowserFilesShape = {
  readonly copyText: (text: string) => Effect.Effect<void, ClipboardRefused>;
  readonly download: (file: FileContent) => Effect.Effect<void>;
};

const BROWSER_READS_THE_URL_AFTER_THE_CLICK = '10 seconds';

function startDownload({ name, text, type }: FileContent): string {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  return url;
}

function revokeLater(url: string) {
  return Effect.sleep(BROWSER_READS_THE_URL_AFTER_THE_CLICK).pipe(
    Effect.andThen(Effect.sync(() => URL.revokeObjectURL(url))),
    Effect.forkDetach,
  );
}

export class BrowserFiles extends Context.Service<BrowserFiles, BrowserFilesShape>()(
  'core/browser-files/BrowserFiles',
) {
  static readonly layer = Layer.succeed(BrowserFiles, {
    copyText: (text) =>
      Effect.tryPromise({
        try: () => navigator.clipboard.writeText(text),
        catch: (cause) => new ClipboardRefused({ cause }),
      }),
    download: (file) =>
      Effect.sync(() => startDownload(file)).pipe(Effect.flatMap(revokeLater), Effect.asVoid),
  });
}
