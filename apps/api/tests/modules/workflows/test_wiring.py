from typing import get_args

from reelforge.modules.steps import ANSWER_FILE, PROMPT
from reelforge.modules.steps.domain.critique import Role
from reelforge.modules.workflows import NODE_TYPES
from reelforge.modules.workflows.domain.providers import ELEVENLABS_KEY, PROVIDERS
from reelforge.modules.workflows.infra.providers import default_providers
from reelforge.modules.workflows.service.catalog import node_types
from reelforge.modules.workflows.service.runners import RUNNERS
from reelforge.providers.cloud.elevenlabs import KEY_VARIABLE


def test_every_node_type_has_a_runner() -> None:
    assert RUNNERS.keys() == NODE_TYPES.keys()


def test_every_provider_has_a_factory() -> None:
    assert default_providers().keys() == PROVIDERS.keys()


def test_the_elevenlabs_key_is_the_one_the_adapter_reads() -> None:
    assert ELEVENLABS_KEY == KEY_VARIABLE


def test_the_critic_writes_the_file_the_step_reads() -> None:
    assert NODE_TYPES["agent"].files == (ANSWER_FILE,)


def test_the_critic_roles_are_those_of_the_step() -> None:
    role = NODE_TYPES["agent"].params.model_fields["role"].annotation
    assert get_args(role) == get_args(Role)


def test_the_keyframes_style_serves_the_prompt_of_the_step() -> None:
    keyframes = next(kind for kind in node_types() if kind.type == "keyframes")

    assert keyframes.params["properties"]["style"]["prompt"] == PROMPT
