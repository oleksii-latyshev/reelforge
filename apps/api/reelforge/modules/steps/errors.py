from reelforge.modules.providers import MotionError


class ScriptError(Exception):
    pass


class ScriptRejectedError(ScriptError):
    def __init__(self, attempts: int, problem: str) -> None:
        super().__init__(
            f"The model returned no valid script in {attempts} attempts. Last problem: {problem}."
        )


class AgentError(Exception):
    pass


class CritiqueRejectedError(AgentError):
    def __init__(self, attempts: int, problem: str) -> None:
        super().__init__(
            f"The critic returned no valid answer in {attempts} attempts. Last problem: {problem}."
        )


class UnknownAgentRoleError(AgentError):
    def __init__(self, role: str) -> None:
        super().__init__(f"The agent role '{role}' is not known.")


class SubtitlesError(Exception):
    pass


class VoiceFilesMissingError(SubtitlesError):
    def __init__(self, names: list[str]) -> None:
        super().__init__(f"Missing voice files: {', '.join(names)}. Run the voice step first.")


class AssembleError(Exception):
    pass


class AssembleInputsMissingError(AssembleError):
    def __init__(self, names: list[str]) -> None:
        super().__init__(
            f"Missing {', '.join(names)}. Run the motion, voice and subtitles nodes first."
        )


class ToolMissingError(AssembleError):
    def __init__(self, name: str) -> None:
        super().__init__(f"{name} is not installed. Install ffmpeg with `brew install ffmpeg`.")


class ToolFailedError(AssembleError):
    def __init__(self, name: str, stderr: str) -> None:
        super().__init__(f"{name} failed: {stderr.strip()}")


class ClipLengthUnreadableError(AssembleError):
    def __init__(self, name: str) -> None:
        super().__init__(f"ffprobe could not read the length of {name}.")


class VoiceMissingError(MotionError):
    def __init__(self, name: str, folder: str) -> None:
        super().__init__(f"{name} is missing from {folder}/; run the voice node first.")


class VideoMotionNotEnabledError(MotionError):
    def __init__(self, number: int) -> None:
        super().__init__(
            f"Scene {number} asks for motion 'video'; run with --video to render it with "
            "LTX-Video (experimental), or set it to 'parallax' in script.json."
        )


class ClipLengthsMismatchError(MotionError):
    def __init__(self, lengths: int, scenes: int) -> None:
        super().__init__(f"Got {lengths} clip lengths for {scenes} scenes.")


class RusageFailedError(OSError):
    def __init__(self, pid: int) -> None:
        super().__init__(f"proc_pid_rusage failed for pid {pid}")
