"""How a cloud provider's failure reaches the step: worth retrying, or final."""


class ProviderError(Exception):
    """A cloud provider failed; the message is the provider's own."""


class TransientError(ProviderError):
    """Rate limits, overload, timeouts and server errors: retry with backoff."""


class PermanentError(ProviderError):
    """Bad key, exhausted quota, invalid request: retrying cannot help, so the step fails."""


def is_transient_status(status: int) -> bool:
    return status == 429 or status >= 500
