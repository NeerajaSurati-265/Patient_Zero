# Patient Zero — common tasks. `make help` lists them.
SHELL := /usr/bin/env bash
PY    := env -u PYTHONPATH .venv/bin/python
WEB   := cd web &&

.PHONY: help dev data data-small test test-py test-web e2e perf lint format typecheck check codegen schema clean

help: ## List tasks
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  \033[1m%-12s\033[0m %s\n", $$1, $$2}'

dev: ## Install, generate data if missing, run API :8000 + web :5173
	./dev.sh

data: ## Regenerate the 100k-file dataset
	$(PY) -m generator.simulate --files 100000 --out data/patient_zero.db

data-small: ## Generate the 5k and 25k datasets used for perf comparison
	$(PY) -m generator.simulate --files 5000 --out data/pz_5k.db
	$(PY) -m generator.simulate --files 25000 --out data/pz_25k.db

test: test-py test-web e2e ## All tests

test-py: ## pytest (generator + API)
	$(PY) -m pytest -q

test-web: ## Vitest unit + component tests
	$(WEB) npm test

e2e: ## Playwright (starts servers if they are not running)
	$(WEB) npx playwright test --project=chromium

perf: ## Perf matrix at 5k / 25k / 100k against the production build
	$(WEB) ./scripts/perf-matrix.sh

lint: ## ruff + eslint + prettier
	$(PY) -m ruff check .
	$(PY) -m ruff format --check .
	$(WEB) npm run lint
	$(WEB) npm run contrast
	$(WEB) npm run check-docs

format: ## Auto-format Python and web code
	$(PY) -m ruff format .
	$(WEB) npm run format && npm run codegen

typecheck: ## TypeScript strict check
	$(WEB) npm run typecheck

check: lint typecheck test ## Everything CI runs

schema: ## Re-export web/schema.graphql from the Strawberry schema, then regenerate types
	$(PY) -m api.export_schema
	$(WEB) npm run codegen

clean: ## Remove build output and test artefacts (keeps data/ and deps)
	rm -rf web/dist web/dist-static web/test-results web/playwright-report web/perf-out .run
