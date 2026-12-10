"""Split the LTX-Video checkpoint into its diffusion model and VAE for ComfyUI's separate loaders.

Loading the whole checkpoint briefly holds both parts twice, which peaked at 11.3 GB on the M1 Pro
16 GB; loaded one at a time they stay under the limit (docs/engineering/benchmarks.md).

Run once with ComfyUI's own Python, which has torch and safetensors (CI never runs this file):

    ~/ComfyUI/.venv/bin/python apps/api/scripts/split_ltxv_checkpoint.py ~/ComfyUI

The checkpoint keeps the diffusion model under `model.diffusion_model.` and the VAE under `vae.`
(ComfyUI `supported_models.py`, LTXV `vae_key_prefix`); both files keep its `config` metadata,
which ComfyUI reads to configure the VAE.
"""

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
