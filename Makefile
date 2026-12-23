.PHONY: run test image

# Settings come from .env when there is one, written NAME=value without spaces.
run: frontend/node_modules
	cd frontend && npm run build
	set -ae; [ ! -f .env ] || . ./.env; set +a; go run ./cmd/playground

# Everything CI checks, except the npm audit and the image.
test: frontend/node_modules
	test -z "$$(gofmt -l cmd internal)"
	go mod tidy -diff
	go vet ./...
	go test -race ./...
	cd frontend && npm run format:check && npm run lint && npm run typecheck && npm test
	cd frontend && npx playwright install chromium && npm run build && npm run e2e

image:
	docker build -t bndspace-playground .

frontend/node_modules: frontend/package-lock.json
	cd frontend && npm ci
	touch $@
