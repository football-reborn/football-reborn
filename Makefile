.DEFAULT_GOAL := help

# HOST: address `make game` serves on (default 127.0.0.1).
# PORT: port `make game` serves on (default 2101).
# GAME_SERVE: dev serves the game, preview serves a build, build only builds it.
# SEASONS: seasons each career plays for balance runs (default 20) and game-bench (default 1).
# SEED: first seed of a balance run or game-bench (default 1).
# WORLD: set to 1 to play the four-league world instead of the 20-club fixture.
# WORKERS: worker threads for balance runs (default: as many as the machine allows).
# RUNS: careers `make balance-long` plays (default 10).
# YEARS: seasons each career plays in `make balance-long` (default 30).
# BANDS: lifecycle or all, which bands `make balance-long` judges (default lifecycle).
# SIZE: world size for `make balance-long`: 2, 2s, 3, 3s, 4 or 4s.
# REF: commit whose reports `make balance-baseline` reads (default HEAD).
# LONG: set to 1 for `make balance-baseline` to run the long balance.
# OUT: folder `make balance-baseline` copies its reports to.
# SLIDER_SEASONS: seasons the slider balance run plays (default 4).
# TACTICS_SEASONS: seasons the tactics balance run plays (default 40).
# SIGNAL_SEASONS: seasons the signal balance run plays (default 36).
# APK_RELEASE_KEYSTORE: keystore that signs a release APK; unset builds a debug APK.
# APK_VERSION_CODE: build number of the APK (default: the commit count).
# ANDROID_HOME: path to the Android SDK, for `make android`.
# ANDROID_SDK_ROOT: path to the Android SDK when ANDROID_HOME is unset, for `make android`.
# JAVA_HOME: path to JDK 21, for `make android`.

.PHONY: help game runtime-pack game-bench android balance balance-long balance-baseline \
        balance-sliders balance-tactics balance-signal test test-unit test-e2e

help:
	@awk 'BEGIN { FS = ":.*## " } /^[a-zA-Z0-9_-]+:.*## / { printf "%-20s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

# Serve the game on HOST:PORT: builds the runtime pack when stale, copies the data and starts Vite.
game: ## Serve the game on HOST:PORT
	bash scripts/game.sh

# Build the game's data from the official almanac: build/runtime-pack.json, its gzip copy and build/almanac/.
runtime-pack: ## Build the game's data from the official almanac
	node --disable-warning=ExperimentalWarning scripts/official-almanac.ts

# Play SEASONS seasons of the four-league world in a worker thread and print the bench report.
game-bench: ## Run the engine bench for SEASONS seasons on SEED
	@$(MAKE) --no-print-directory runtime-pack
	SEASONS="$(if $(filter file,$(origin SEASONS)),1,$(SEASONS))" SEED="$(SEED)" bash scripts/capped.sh node game/src/bench/node.ts

# Build the Android APK: the app web bundle, Capacitor's sync and Gradle. Needs JDK 21 and the Android SDK.
# The runtime pack is unpacked because Gradle drops the extension of a compressed asset.
APK_VERSION_CODE ?= $(shell git rev-list --count HEAD 2>/dev/null || echo 1)
android: ## Build the Android APK
	@if [ -z "$$ANDROID_HOME" ] && [ -z "$$ANDROID_SDK_ROOT" ]; then echo "android: no Android SDK: set ANDROID_HOME to the SDK's path" >&2; exit 1; fi
	@if ! command -v java >/dev/null 2>&1 && [ ! -x "$${JAVA_HOME:-}/bin/java" ]; then echo "android: no JDK found: install JDK 21 and set JAVA_HOME" >&2; exit 1; fi
	GAME_SERVE=app bash scripts/game.sh
	cd game && ../node_modules/.bin/cap sync android
	gunzip -f game/android/app/src/main/assets/public/data/runtime-pack.json.gz
	cd game/android && APK_VERSION_CODE="$(APK_VERSION_CODE)" ./gradlew $(if $(APK_RELEASE_KEYSTORE),assembleRelease,assembleDebug)

# Balance harness, season mode: SEASONS careers on seeds SEED..., judged on the season bands; writes
# reports/balance/latest.{json,md}, exit 1 on a FAIL. WORLD=1 plays the four-league world of 160 clubs instead
# of the 20-club fixture. Every balance target plays the game's own data, the official almanac's runtime pack.
SEASONS ?= 20
SEED ?= 1
WORLD ?=
WORLD_FLAG = $(if $(filter 1,$(WORLD)),--world,)
WORKERS ?=
WORKERS_FLAG = $(if $(WORKERS),--workers $(WORKERS),)
balance: runtime-pack ## Play SEASONS careers on SEED and judge the season bands
	bash scripts/capped.sh node packages/engine/bin/balance.ts --seasons $(SEASONS) --seed $(SEED) $(WORLD_FLAG) $(WORKERS_FLAG)

# Balance harness, long mode: RUNS careers of YEARS seasons on seeds SEED...; BANDS=lifecycle judges the bands
# that hold without transfers and prints the market bands, BANDS=all judges every band; writes
# reports/balance/long.{json,md}, exit 1 on a judged FAIL.
RUNS ?= 10
YEARS ?= 30
BANDS ?= lifecycle
# SIZE (with WORLD=1) plays a world of 2, 3 or 4 leagues, with an s when they keep their second division.
SIZE ?=
SIZE_FLAG = $(if $(SIZE),--size $(SIZE),)
balance-long: runtime-pack ## Play RUNS careers of YEARS seasons and judge the long-run bands
	bash scripts/capped.sh node packages/engine/bin/balance.ts --long --runs $(RUNS) --years $(YEARS) --seed $(SEED) --bands $(BANDS) $(WORLD_FLAG) $(SIZE_FLAG) $(WORKERS_FLAG)

# Reports of `make balance` (or with LONG=1 `make balance-long`) at REF, reused from a cache keyed by the
# engine, the contract, the official almanac's pin, the runtime pack, Node and the flags.
REF ?= HEAD
balance-baseline: ## Write the balance reports of REF for comparison
	node --disable-warning=ExperimentalWarning scripts/balance-baseline.ts --ref $(REF) $(if $(OUT),--out $(OUT),) -- $(if $(filter 1,$(LONG)),--long --runs $(RUNS) --years $(YEARS) --seed $(SEED) --bands $(BANDS) $(SIZE_FLAG),--seasons $(SEASONS) --seed $(SEED)) $(WORLD_FLAG)

# Balance harness, slider mode: every club of the 20-club fixture plays a season from matchday 1 at neutral
# sliders and at each slider value 1, 2, 4 and 5 in turn; writes reports/balance/sliders.{json,md}.
SLIDER_SEASONS ?= 4
balance-sliders: runtime-pack ## Measure the effect of each slider value
	bash scripts/capped.sh node packages/engine/bin/balance.ts --sliders --seasons $(SLIDER_SEASONS) --seed $(SEED)

# Balance harness, tactics mode: each fixture season is replayed with the lineups placed by the coach's score
# and with each other formation the club can field; writes reports/balance/tactics.{json,md}.
TACTICS_SEASONS ?= 40
balance-tactics: runtime-pack ## Measure lineup placement and formations
	bash scripts/capped.sh node packages/engine/bin/balance.ts --tactics --seasons $(TACTICS_SEASONS) --seed $(SEED)

# Balance harness, signal mode: fixture seasons from SEED, every league match forked at minute 60; writes
# reports/balance/signal.{json,md}.
SIGNAL_SEASONS ?= 36
balance-signal: runtime-pack ## Measure how much play decides match results
	bash scripts/capped.sh node packages/engine/bin/balance.ts --signal --seasons $(SIGNAL_SEASONS) --seed $(SEED)

# Tiered tests: unit, e2e, conformance, security and balance.
test: ## Run every test tier
	bash run_tests.sh

test-unit: ## Run the unit tier
	bash run_tests.sh unit

test-e2e: ## Run the browser end-to-end tier
	bash run_tests.sh e2e
