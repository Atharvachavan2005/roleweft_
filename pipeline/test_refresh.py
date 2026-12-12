"""Offline publishing checks."""
import os
os.environ["LLM_PROVIDER"] = "off"

from run import check_volume, LLM, STATE, fetch_boards
from unittest.mock import patch
from urllib.error import HTTPError
import sources

for count, previous in [(0, 0), (0, 42), (49, 100)]:
    try:
        check_volume([{}] * count, previous)
    except RuntimeError:
        continue
    raise AssertionError("Unexpected publication of a collapsed feed")
check_volume([{}] * 50, 100)
assert not LLM(STATE / "llm_cache.json").providers
with patch("urllib.request.urlopen") as request:
    for code in (401, 403, 429):
        url = f"https://example-{code}.invalid/jobs"
        request.side_effect = HTTPError(url, code, "stop", {}, None)
        for expected in (HTTPError, RuntimeError):
            try:
                sources.http(url)
            except expected:
                pass
            else:
                raise AssertionError("Expected the host to stop")
        assert request.call_count == 1
        request.reset_mock()

with patch.object(sources, "himalayas", return_value=[]), patch.object(sources, "remotive", return_value=[]), patch.object(sources, "jobicy", return_value=[]), patch.object(sources, "linkedin") as linkedin:
    fetch_boards()
    linkedin.assert_not_called()
print("Refresh checks passed")
