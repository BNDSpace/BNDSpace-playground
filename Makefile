.PHONY: run test image

# Settings come from .env when there is one.
run: frontend/node_modules
	cd frontend && npm run build
	set -a; [ ! -f .env ] || . ./.env; set +a; go run ./cmd/playground

# Everything CI checks, except the npm audit and the image.
test: frontend/node_modules
	test -z "$$(gofmt -l cmd internal)"
	go mod tidy -diff
	go vet ./...
	go test -race ./...
	cd frontend && npm run format:check && npm run lint && npm run typecheck && npm test
	cd frontend && npm run build && npm run e2e

image:
	docker build -t bndspace-playground .

frontend/node_modules: frontend/package-lock.json
	cd frontend && npm ci && npx playwright install chromium
	touch $@
