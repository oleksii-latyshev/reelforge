import sys
from pathlib import Path

from safetensors import safe_open
from safetensors.torch import save_file

NAME = "ltxv-2b-0.9.8-distilled"


def split(comfyui: Path) -> None:
    source = comfyui / "models" / "checkpoints" / f"{NAME}.safetensors"
    targets = {
        "model.diffusion_model.": (
            comfyui / "models" / "diffusion_models" / f"{NAME}-model.safetensors",
            False,
        ),
        "vae.": (comfyui / "models" / "vae" / f"{NAME}-vae.safetensors", True),
    }
    with safe_open(str(source), "pt") as checkpoint:
        metadata = checkpoint.metadata() or {}
        keys = list(checkpoint.keys())
        for prefix, (target, strip) in targets.items():
            tensors = {
                (key.removeprefix(prefix) if strip else key): checkpoint.get_tensor(key)
                for key in keys
                if key.startswith(prefix)
            }
            target.parent.mkdir(parents=True, exist_ok=True)
            temporary = target.with_suffix(".tmp")
            save_file(tensors, str(temporary), metadata=metadata)
            temporary.replace(target)
            print(f"{target}: {len(tensors)} tensors")
            del tensors


if __name__ == "__main__":
    split(Path(sys.argv[1]).expanduser())
