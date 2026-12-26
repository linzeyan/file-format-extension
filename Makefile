# file-format-extension: a browser extension that makes raw JSON, YAML, XML and other data files readable.
#
#   make setup    install dependencies and the pre-push hook
#   make run      open Chrome with the extension, reloading on changes
#   make check    everything to pass before a push or a tag

SHELL     := /bin/bash
PNPM      ?= pnpm
RSVG      ?= rsvg-convert
ICON_PNGS := public/icon-16.png public/icon-32.png public/icon-48.png public/icon-128.png

.DEFAULT_GOAL := help
.PHONY: help setup run run-firefox build build-firefox zip zip-firefox site \
        test test-watch lint check icons clean clean-all

help: ## Show this help
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

setup: ## Install dependencies and the pre-push hook
	$(PNPM) install --frozen-lockfile
	git config core.hooksPath .githooks

run: icons ## Open Chrome with the extension, reloading on changes
	$(PNPM) dev

run-firefox: icons ## The same in Firefox
	$(PNPM) dev:firefox

build: icons ## Chrome build in .output/chrome-mv3
	$(PNPM) build

build-firefox: icons ## Firefox build in .output/firefox-mv3
	$(PNPM) build:firefox

zip: icons ## Chrome zip in .output
	$(PNPM) zip

zip-firefox: icons ## Firefox zip and its sources zip in .output
	$(PNPM) zip:firefox

site: build ## Product page in build/site, with the built viewer as its demo
	mkdir -p build/site
	cp -R site/. build/site/
	cp public/icon.svg build/site/
	cp .output/chrome-mv3/viewer.js build/site/demo/

test: ## Unit tests
	$(PNPM) test

test-watch: ## Unit tests, again on every change
	$(PNPM) test:watch

lint: ## Types (here and in pre-push, not in CI)
	$(PNPM) typecheck
	@git diff --quiet HEAD && git rev-parse 'HEAD^{tree}' >"$$(git rev-parse --git-path lint-ok)" || true

check: lint test build build-firefox ## Everything to pass before a push or a tag

icons: $(ICON_PNGS) ## PNG icons from public/icon.svg

public/icon-%.png: public/icon.svg
	$(RSVG) -w $* -h $* $< -o $@

clean: ## Remove build output
	rm -rf .output .wxt build

clean-all: clean ## Remove build output and the generated icons
	rm -f $(ICON_PNGS)
