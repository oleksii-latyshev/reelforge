from pathlib import Path


class LLMError(Exception):
    pass


class OllamaModelMissingError(LLMError):
    def __init__(self, model: str) -> None:
        super().__init__(f"Ollama has no model {model}. Run `ollama pull {model}`.")


class OllamaFailedError(LLMError):
    def __init__(self, detail: str) -> None:
        super().__init__(f"Ollama failed: {detail}")


class OllamaNotRunningError(LLMError):
    def __init__(self) -> None:
        super().__init__("Ollama is not running. Start it with `ollama serve`.")


class OllamaAnswerError(LLMError):
    def __init__(self, model: str, answer: str) -> None:
        super().__init__(f"{model} was asked for yes or no and answered '{answer}'.")


class OllamaUnloadError(LLMError):
    def __init__(self, model: str, detail: str) -> None:
        super().__init__(f"Ollama could not unload {model}: {detail}")


class ImageError(Exception):
    pass


class MfluxMissingError(ImageError):
    def __init__(self) -> None:
        super().__init__(
            "mflux is not installed. Run `uv sync --all-packages --extra local` on a Mac with "
            "Apple Silicon."
        )


class ModelLoadError(ImageError):
    def __init__(self, model: str, detail: object) -> None:
        super().__init__(f"Could not load {model}: {detail}")


class MotionError(Exception):
    pass


class FfmpegMissingError(MotionError):
    def __init__(self) -> None:
        super().__init__("ffmpeg is not installed. Install it with `brew install ffmpeg`.")


class FfmpegFailedError(MotionError):
    def __init__(self, name: str, detail: str) -> None:
        super().__init__(f"ffmpeg could not render {name}: {detail}")


class ComfyUIMissingError(MotionError):
    def __init__(self, home: Path) -> None:
        super().__init__(
            f"ComfyUI is not installed in {home}; follow docs/engineering/repository.md "
            "or set REELFORGE_COMFYUI to its folder."
        )


class PortTakenError(MotionError):
    def __init__(self, port: int) -> None:
        super().__init__(f"Another program already listens on port {port}; stop it and run again.")


class ComfyUIExitedError(MotionError):
    def __init__(self, log_tail: str) -> None:
        super().__init__(f"ComfyUI exited while starting: {log_tail}")


class ComfyUIStartTimeoutError(MotionError):
    def __init__(self, seconds: float) -> None:
        super().__init__(f"ComfyUI did not answer within {seconds:.0f} s.")


class ComfyUIRejectedError(MotionError):
    def __init__(self, detail: str) -> None:
        super().__init__(f"ComfyUI rejected the workflow: {detail}")


class ComfyUIFailedError(MotionError):
    def __init__(self, reason: str) -> None:
        super().__init__(f"ComfyUI failed: {reason}")


class ComfyUIStoppedError(MotionError):
    def __init__(self, log_tail: str) -> None:
        super().__init__(f"ComfyUI stopped while rendering: {log_tail}")


class ComfyUIRunTimeoutError(MotionError):
    def __init__(self, seconds: float) -> None:
        super().__init__(f"ComfyUI did not finish within {seconds:.0f} s.")


class ComfyUIAnswerError(MotionError):
    def __init__(self, status: int, path: str, body: str) -> None:
        super().__init__(f"ComfyUI answered {status} to {path}: {body}")


class SceneNotVideoError(MotionError):
    def __init__(self, scene: str) -> None:
        super().__init__(f"{scene} is not marked 'video' in script.json.")


class NoClipSavedError(MotionError):
    def __init__(self) -> None:
        super().__init__("ComfyUI finished without saving a clip.")


class InvalidClipLengthError(ValueError):
    def __init__(self, seconds: float) -> None:
        super().__init__(f"A clip needs a positive length, not {seconds} s.")


class ClipTooLongError(MotionError):
    def __init__(self, model: str, platform: str, longest: int, seconds: float) -> None:
        super().__init__(
            f"{model} on {platform} renders at most {longest} s; this scene needs {seconds:.1f} s."
        )


class CloudError(Exception):
    def __init__(self, message: str, *, transient: bool) -> None:
        super().__init__(message)
        self.transient = transient


class RequestFailedError(CloudError):
    def __init__(self, method: str, url: str, detail: object) -> None:
        super().__init__(f"{method} {url} failed: {detail}", transient=True)


class ResponseFailedError(CloudError):
    def __init__(self, status: int, url: str, detail: str, *, transient: bool) -> None:
        super().__init__(f"{status} from {url}: {detail}", transient=transient)


class StillRunningError(CloudError):
    def __init__(self, waited: float) -> None:
        super().__init__(f"Still running after {waited:.0f} s; gave up.", transient=False)


class JobFailedError(CloudError):
    def __init__(self, platform: str, model: str, detail: str, *, transient: bool) -> None:
        super().__init__(f"{platform} {model}: {detail}", transient=transient)
