"""Offline publishing checks."""
import os
os.environ["LLM_PROVIDER"] = "off"

from run import check_volume, LLM, STATE

for count, previous in [(0, 0), (0, 42), (49, 100)]:
    try:
        check_volume([{}] * count, previous)
    except RuntimeError:
        continue
    raise AssertionError("Unexpected publication of a collapsed feed")
check_volume([{}] * 50, 100)
assert not LLM(STATE / "llm_cache.json").providers
print("Refresh checks passed")
