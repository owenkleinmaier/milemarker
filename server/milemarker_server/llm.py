from typing import Any

import anthropic

from .models import UpstreamError
from .suggest import SYSTEM_PROMPT, TOOL_NAME, TOOL_SCHEMA


class AnthropicProposer:
    """Asks Claude for stops through one strict tool; returns the raw tool input, unvalidated."""

    def __init__(self, api_key: str, model: str) -> None:
        self.client = anthropic.AsyncAnthropic(api_key=api_key)
        self.model = model

    async def propose(self, prompt: str) -> Any:
        try:
            response = await self.client.messages.create(
                model=self.model,
                max_tokens=8000,
                system=SYSTEM_PROMPT,
                tools=[
                    {
                        "name": TOOL_NAME,
                        "description": "Submit the proposed road trip stops.",
                        "input_schema": TOOL_SCHEMA,
                        "strict": True,
                    }
                ],
                tool_choice={"type": "auto"},
                messages=[{"role": "user", "content": prompt}],
            )
        except anthropic.AuthenticationError as e:
            raise UpstreamError("The Anthropic API key was rejected.") from e
        except anthropic.RateLimitError as e:
            raise UpstreamError("The suggestion model is rate limited. Try again shortly.") from e
        except anthropic.APIError as e:
            raise UpstreamError("The suggestion model is unavailable right now.") from e
        for block in response.content:
            if block.type == "tool_use" and block.name == TOOL_NAME:
                return block.input
        return None
