# FILE: tests/backend/conftest.py
import sys
import os

# Ensure the repo root is on the path so `services.api.app` is importable
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..'))

# Disable GPU for tests
os.environ["CUTBACK_USE_GPU"] = "false"
os.environ["CUTBACK_DEVICE"] = "cpu"
os.environ["CUTBACK_ANTHROPIC_API_KEY"] = "test-key"
