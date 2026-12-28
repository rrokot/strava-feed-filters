"""Paths, the version and settings shared by the project scripts."""
import os
import re
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
USER_SCRIPT_PATH = ROOT / "strava-photo-filter-toggle.user.js"

VERSION_PATTERN = re.compile(
    r"^(?P<prefix>// @version\s+)(?P<version>\d+\.\d+\.\d+)$",
    re.MULTILINE,
)


def find_version(userscript: str) -> re.Match[str]:
    version_match = VERSION_PATTERN.search(userscript)
    if version_match is None:
        sys.exit(f"{USER_SCRIPT_PATH.name} has no X.Y.Z // @version line")
    return version_match


def required_env(name: str) -> str:
    if value := os.environ.get(name):
        return value
    sys.exit(f"{name} is not set")
