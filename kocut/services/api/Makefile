# FILE: services/api/Makefile

.PHONY: install install-dev run test lint typecheck clean

PYTHON := python3
PIP    := pip3
PORT   ?= 7860

install:
	$(PIP) install -r requirements.txt

install-dev:
	$(PIP) install -r requirements.txt -r requirements-dev.txt

run:
	CUTBACK_PORT=$(PORT) $(PYTHON) -m app.main

run-gpu:
	CUTBACK_PORT=$(PORT) CUTBACK_USE_GPU=true CUTBACK_DEVICE=cuda $(PYTHON) -m app.main

run-cpu:
	CUTBACK_PORT=$(PORT) CUTBACK_USE_GPU=false CUTBACK_DEVICE=cpu $(PYTHON) -m app.main

test:
	cd ../.. && $(PYTHON) -m pytest tests/backend/ -v

test-fast:
	cd ../.. && $(PYTHON) -m pytest tests/backend/ -v -k "not test_detects_silence"

lint:
	ruff check app/

typecheck:
	mypy app/ --ignore-missing-imports

format:
	ruff format app/

clean:
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null; true
	find . -type d -name .pytest_cache -exec rm -rf {} + 2>/dev/null; true
	find . -name "*.pyc" -delete 2>/dev/null; true
